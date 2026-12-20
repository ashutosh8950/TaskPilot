const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('@playwright/test');

const baseURL = 'http://127.0.0.1:3100';
const authDir = path.join(__dirname, '.auth');

async function loginAndSave(browser, email, password, fileName) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto('/');
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.locator('[data-action="login"]').click();
  await page.locator('#app-screen.visible').waitFor({ state: 'visible' });
  await context.storageState({ path: path.join(authDir, fileName) });
  await context.close();
}

module.exports = async function globalSetup() {
  fs.mkdirSync(authDir, { recursive: true });
  const browser = await chromium.launch();
  try {
    await loginAndSave(browser, 'admin@pilot.com', 'admin123', 'admin.json');
    await loginAndSave(browser, 'jane@pilot.com', 'pass123', 'jane.json');
  } finally {
    await browser.close();
  }
};
