// Isolated test infrastructure only. No application login/session code.
import { Provider } from 'oidc-provider';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes, generateKeyPairSync } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const host = '127.0.0.1';
const binary = process.env.SB_BIN;
if (!binary) throw new Error('Set SB_BIN to the SilverBullet server binary');
const random = () => randomBytes(32).toString('hex');
const root = await mkdtemp(join(tmpdir(), 'sb-local-oidc-'));
let child, browser, step = 'start loopback fixture';
const idp = createServer();
const listen = async server => {
  server.listen(0, host);
  await once(server, 'listening');
  return server.address().port;
};

async function run() {
  const temp = createServer();
  const port = await listen(temp);
  const issuer = 'http://' + host + ':' + await listen(idp);
  temp.close();
  const base = 'http://' + host + ':' + port;
  const callback = base + '/.auth/central/oidc/callback';
  const secret = random();
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const config = {
    clients: [{
      client_id: 'silverbullet-test', client_secret: secret, redirect_uris: [callback],
      grant_types: ['authorization_code'], response_types: ['code'],
      token_endpoint_auth_method: 'client_secret_basic',
    }],
    jwks: {keys: [{ ...privateKey.export({format: 'jwk'}), use: 'sig', alg: 'RS256', kid: 'test-signing' }]},
    cookies: { keys: [random()] },
    claims: { email: ['email', 'email_verified'], profile: ['name'] },
    features: { devInteractions: {enabled: true} },
    findAccount: async (_ctx, name) => {
      if (!['fern', 'ash'].includes(name)) return;
      return { accountId: name, async claims() {
        return {sub: name, name, email: name + '@example.test', email_verified: true};
      }};
    },
  };
  const provider = new Provider(issuer, config);
  idp.on('request', provider.callback());
  const adminPassword = random();
  step = 'start clean SilverBullet';
  execFileSync(binary, ['setup', '--admin', 'garden-admin:' + adminPassword, root], {stdio:'ignore'});
  child = spawn(binary, ['--hostname',host,'--port',String(port),root], {
    env: {PATH:process.env.PATH, HOME:root, SB_UPDATE_CHECK:'0'}, stdio:'ignore',
  });
  for (let i=0; i<100; i++) {
    if (await fetch(base + '/.dashboard/login').then(r=>r.ok).catch(()=>false)) break;
    await pause(100);
  }
  browser = await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
  async function userPage() {
    const context = await browser.newContext();
    context.setDefaultTimeout(12000);
    // Never contact an external identity provider or asset host.
    await context.route('**/*', route => [base, issuer].includes(new URL(route.request().url()).origin)
      ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.goto(base + '/.dashboard/login');
    return page;
  }
  const button = (page, name) => page.getByRole('button',{name,exact:true});
  const field = (page, name) => page.getByLabel(name, {exact:true});
  async function interaction(page, identity) {
    await page.waitForURL(url=>url.origin===issuer && url.pathname.startsWith('/interaction/'));
    await page.locator('input[name=login]').fill(identity);
    await page.locator('input[name=password]').fill(random());
    await button(page, 'Sign-in').click();
    await button(page, 'Continue').click();
  }
  step='admin sign in';
  const admin=await userPage();
  await field(admin,'Username').fill('garden-admin');
  await field(admin,'Password').fill(adminPassword);
  await button(admin,'Sign in').click();
  step='dashboard authentication settings';
  await admin.getByRole('link',{name:'Settings',exact:true}).click();
  await admin.getByRole('link',{name:'Authentication',exact:true}).click();
  await button(admin,'Set up SSO').click();
  step='configure local OIDC';
  await field(admin,'Provider').selectOption('oidc');
  const originField=field(admin,'Server address');
  if (await originField.count() && await originField.isEditable()) await originField.fill(base);
  await field(admin,'Issuer URL').fill(issuer);
  await field(admin,'Client ID').fill(config.clients[0].client_id);
  await field(admin,'Client secret').fill(secret);
  const label='Local garden SSO';
  await field(admin,'Sign-in button label').fill(label);
  step='popup test';
  const testPage=admin.waitForEvent('popup');
  await button(admin,'Save and test sign-in').click();
  await interaction(await testPage,'fern');
  step='enable SSO';
  await button(admin,'Enable SSO').click();
  await admin.getByText('SSO is enabled.',{exact:true}).waitFor();
  console.log('PASS OIDC: Dashboard saved, tested and enabled the loopback issuer');
  const adminApi = async (path, data) => {
    const response = await admin.request.fetch(base+'/.dashboard/api/admin/'+path, {
      method:data?'POST':'GET', data, headers:{ Origin: base },
    });
    if (!response.ok()) throw Error('Dashboard status '+response.status());
    return response.json();
  };
  step='add SSO account';
  const {active}=await adminApi('authentication');
  assert.equal(active.issuer,issuer);
  await adminApi('users',{username:'fern-member',admin:false,loginMethod:'sso',
    providerId:active.providerId,expectedEmail:'fern@example.test'});
  await adminApi('spaces',{name:'Fern garden',binding:{prefix:'/garden'},
    members:{'fern-member':{role:'read'}},seedIndex:true});
  step='registered login';
  const member=await userPage();
  await button(member,label).click();
  await interaction(member,'fern');
  await member.waitForURL(url=>url.origin===base && /^\/\.dashboard\/?$/.test(url.pathname));
  await member.getByText('Fern garden', {exact:true}).first().waitFor();
  await member.goto(base+'/garden/');
  await member.locator('#sb-editor .cm-editor').first().waitFor();
  console.log('PASS OIDC: a provisioned SSO member opened the private space');
  step='unprovisioned login';
  const unknown=await userPage();
  await button(unknown,label).click();
  await interaction(unknown,'ash');
  await unknown.waitForURL(url=>url.origin===base);
  await unknown.getByText(/account hasn.t been added to this server or is disabled/i).first().waitFor();
  const response = await unknown.request.get(base+'/garden/.config',{maxRedirects:0});
  assert.equal(response.status(),401);
  console.log('PASS OIDC: unprovisioned identity denied; private space HTTP 401');
}

try {
  await run();
} catch (error) {
  // Avoid logging data supplied to forms, OAuth parameters, or browser traces.
  console.error('FAIL OIDC: '+step+' ('+error.name+')');
  process.exitCode=1;
} finally {
  await browser?.close();
  if(child?.exitCode===null) {
    const stopped=once(child,'exit');
    child.kill('SIGTERM');
    await stopped;
  }
  idp.close();
  idp.closeAllConnections();
  await rm(root,{recursive:true,force:true});
}
