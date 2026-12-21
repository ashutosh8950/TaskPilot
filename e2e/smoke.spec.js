const fs = require('node:fs');
const { test, expect } = require('@playwright/test');

function collectErrors(page) {
  const errors = [];
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', error => errors.push(error.message));
  return errors;
}

function assertNoErrors(errors) {
  expect(errors, `Browser errors:\n${errors.join('\n')}`).toEqual([]);
}

test('public API docs load without CSP violations', async ({ page }) => {
  const policyViolations = [];
  page.on('console', message => {
    if (message.text().includes('Refused to')) policyViolations.push(message.text());
  });

  await page.goto('/api/docs');
  await expect(page.locator('.swagger-ui')).toBeVisible({ timeout: 15000 });
  expect(policyViolations).toEqual([]);
});

async function navigate(page, pageName) {
  await page.locator(`#nav-${pageName}`).click();
  await expect(page.locator(`#page-${pageName}`)).toBeVisible();
}

test.describe('login page', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('loads cleanly and shows a wrong-password error', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await expect(page.locator('#auth-screen')).toBeVisible();
    await expect(page.locator('#login-email')).toBeVisible();
    assertNoErrors(errors);
    errors.length = 0;

    await page.locator('#login-email').fill('admin@pilot.com');
    await page.locator('#login-password').fill('wrong-password');
    await page.locator('[data-action="login"]').click();
    await expect(page.locator('#auth-error')).toContainText('Invalid email or password');

    await expect.poll(() => errors.length).toBeGreaterThan(0);
    expect(errors.every(message => /401/.test(message))).toBe(true);
    expect(errors.every(message => !/Refused to/.test(message))).toBe(true);
  });
});

test.describe('admin smoke', () => {
  test.use({ storageState: 'e2e/.auth/admin.json' });

  test('dashboard shows seeded totals and completion', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await expect(page.locator('#dash-stats')).toBeVisible();
    await expect(page.locator('#dash-stats .stat-card').nth(0).locator('.stat-value')).toHaveText('3');
    await expect(page.locator('#dash-stats .stat-card').nth(1).locator('.stat-value')).toHaveText('8');
    await expect(page.locator('#dash-stats .completion-ring-label')).toHaveText('Overall completion');
    assertNoErrors(errors);
  });

  test('navigates every sidebar page without browser errors', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    for (const pageName of ['dashboard', 'tasks', 'projects', 'team', 'settings', 'notifications']) {
      await navigate(page, pageName);
    }
    assertNoErrors(errors);
  });

  test('task detail shows Labels and Comments', async ({ page }) => {
    await page.goto('/');
    await navigate(page, 'tasks');
    await page.locator('#tasks-kanban .task-card').first().click();
    await expect(page.locator('#modal-task-detail')).toBeVisible();
    await expect(page.locator('#task-detail-body')).toContainText('Labels');
    await expect(page.locator('#task-detail-body')).toContainText('Comments');
  });

  test('theme toggle persists after reload', async ({ page }) => {
    await page.goto('/');
    await page.locator('#app-screen [data-action="toggle-theme"]').click();
    const selectedTheme = await page.evaluate(() => localStorage.getItem('taskpilot-theme'));
    expect(['light', 'dark']).toContain(selectedTheme);
    await page.reload();
    await expect(page.locator('#app-screen')).toHaveClass(/visible/);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('taskpilot-theme'))).toBe(selectedTheme);
  });

  // Synthetic HTML5 events are used because native drag gestures are unreliable in headless CI.
  test('dragging To Do to Done updates status through the API', async ({ page }) => {
    await page.goto('/');
    await navigate(page, 'tasks');
    const source = page.locator('#tasks-kanban .kanban-col[data-status="todo"] .task-card[draggable="true"]').first();
    await expect(source).toBeVisible();
    await expect(source).toHaveAttribute('draggable', 'true');
    const taskId = await source.getAttribute('data-task-id');

    const diagnostics = [];
    page.on('console', message => diagnostics.push(`console:${message.type()}:${message.text()}`));
    page.on('pageerror', error => diagnostics.push(`pageerror:${error.message}`));
    page.on('request', request => diagnostics.push(`request:${request.method()}:${request.url()}`));

    const patchResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'PATCH' &&
      response.url().endsWith(`/api/tasks/${taskId}/status`)
    );

    await source.evaluate((element, id) => {
      const target = document.querySelector('#tasks-kanban .kanban-col[data-status="done"]');
      if (!target) throw new Error('Drag target not found');

      const dataTransfer = new DataTransfer();
      const dispatch = (type, eventElement) => eventElement.dispatchEvent(new DragEvent(type, {
        bubbles: true,
        cancelable: true,
        dataTransfer
      }));

      dispatch('dragstart', element);
      dispatch('dragenter', target);
      dispatch('dragover', target);
      dispatch('drop', target);
      dispatch('dragend', element);
    }, taskId);

    let patchResponse;
    try {
      patchResponse = await patchResponsePromise;
    } catch (error) {
      throw new Error(`PATCH /api/tasks/${taskId}/status was not received.\n${diagnostics.join('\n')}`, { cause: error });
    }
    expect(patchResponse.ok(), diagnostics.join('\n')).toBe(true);

    await expect.poll(async () => page.evaluate(async id => {
      const token = localStorage.getItem('token');
      const response = await fetch(`/api/tasks/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      return response.ok ? (await response.json()).status : null;
    }, taskId)).toBe('done');
  });

  test('mobile hamburger opens and closes the sidebar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const hamburger = page.locator('#app-screen .mobile-menu-toggle').first();
    await hamburger.click();
    await expect(page.locator('body')).toHaveClass(/sidebar-open/);
    await hamburger.click();
    await expect(page.locator('body')).not.toHaveClass(/sidebar-open/);
  });

  test('Settings export contains no password hashes or token versions', async ({ page }) => {
    await page.goto('/');
    await navigate(page, 'settings');
    const downloadPromise = page.waitForEvent('download');
    await page.locator('[data-action="export-data"]').click();
    const download = await downloadPromise;
    const downloadPath = await download.path();
    const content = fs.readFileSync(downloadPath, 'utf8');
    expect(content).not.toContain('password_hash');
    expect(content).not.toContain('token_version');
  });
});

test.describe('member smoke', () => {
  test.use({ storageState: 'e2e/.auth/jane.json' });

  test('hides label management, data export, and reset-password controls', async ({ page }) => {
    await page.goto('/');
    await navigate(page, 'settings');
    await expect(page.locator('#labels-management-list')).not.toBeVisible();
    await expect(page.locator('[data-action="export-data"]')).not.toBeVisible();
    await navigate(page, 'team');
    await expect(page.locator('[data-action="reset-password"]')).toHaveCount(0);
  });
});
