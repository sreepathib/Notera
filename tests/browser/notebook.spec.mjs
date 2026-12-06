import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';
const sample = (n) => resolve('public/samples/refraction-' + n + '.webp');
const modal = (p) => p.getByRole('dialog');
async function add(p, kind, title) {
  await modal(p)
    .getByLabel(kind + ' name')
    .fill(title);
  await modal(p)
    .getByRole('button', { name: 'Add ' + kind.toLowerCase(), exact: true })
    .click();
  await expect(modal(p)).toHaveCount(0);
}
test('two mobile sessions create, invite, fill a gap after a retry, and reopen their notes', async ({
  page: a,
  browser,
  baseURL,
}) => {
  const errors = [];
  a.on('pageerror', (e) => errors.push(e.message));
  await a.goto('/');
  await a.getByLabel('Display name').fill('Student A');
  await a.getByLabel('Notebook name').fill('Science club');
  await a.getByRole('button', { name: 'Create notebook', exact: true }).click();
  await expect(a.getByRole('heading', { name: 'Add your first subject' })).toBeVisible();
  await a.getByRole('main').getByRole('button', { name: 'Add subject' }).click();
  await add(a, 'Subject', 'Physics');
  await a.getByRole('main').getByRole('button', { name: 'Add chapter' }).click();
  await add(a, 'Chapter', 'Ray Optics');
  await a.getByRole('main').getByRole('button', { name: 'Add topic', exact: true }).first().click();
  await add(a, 'Topic', 'Lens formula derivation');
  await a.getByRole('button', { name: 'Lens formula derivation', exact: true }).click();
  await a.getByRole('button', { name: 'Add notes', exact: true }).click();
  await modal(a)
    .getByLabel('Choose photos')
    .setInputFiles([sample(1), sample(3)]);
  await modal(a).getByRole('button', { name: 'Move refraction-3.webp up' }).click();
  await expect(modal(a).getByLabel('Page number for refraction-3.webp')).toHaveValue('1');
  await modal(a).getByRole('button', { name: 'Move refraction-1.webp up' }).click();
  await modal(a).getByLabel('Page number for refraction-3.webp').fill('3');
  await modal(a).getByRole('button', { name: 'Save notes' }).click();
  await a.getByRole('button', { name: 'Request page 2', exact: true }).click();
  await modal(a).getByRole('button', { name: 'Send request' }).click();
  await expect(a.getByRole('button', { name: 'Add page 2', exact: true })).toBeVisible();
  await a.getByRole('button', { name: 'Chapter overview', exact: true }).click();
  await expect(a.getByRole('button', { name: 'Page 2 requested' })).toBeVisible();
  const chapterFiles = [];
  await a.route('**/_koottu/file/**', async (route) => {
    if (route.request().method() === 'GET') chapterFiles.push(route.request().url());
    await route.continue();
  });
  await a.reload();
  await expect(a.locator('.topic-card img')).toHaveCount(1);
  await expect.poll(() => a.locator('.topic-card img').first().evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  expect(chapterFiles.length).toBeGreaterThan(0);
  expect(chapterFiles.every((url) => url.endsWith('-thumb.jpg'))).toBeTruthy();
  await a.unroute('**/_koottu/file/**');
  await a.getByRole('button', { name: 'Invite friends', exact: true }).click();
  const invite = await modal(a).getByLabel('Study group invite link').inputValue();
  await modal(a).getByRole('button', { name: 'Close dialog' }).click();
  const ctx = await browser.newContext({
    baseURL,
    viewport: { width: 412, height: 915 },
    isMobile: true,
    hasTouch: true,
  });
  const b = await ctx.newPage();
  b.on('pageerror', (e) => errors.push(e.message));
  await b.goto(invite);
  await modal(b).getByLabel('Display name').fill('Student B');
  await modal(b).getByRole('button', { name: 'Join notebook', exact: true }).click();
  await expect(b.getByRole('button', { name: 'Page 2 requested' })).toBeVisible();
  await b.getByRole('button', { name: 'Lens formula derivation', exact: true }).click();
  await b.getByRole('button', { name: 'Add page 2', exact: true }).click();
  await modal(b).getByLabel('Choose photos').setInputFiles(sample(2));
  await expect(modal(b).getByLabel('Page number for refraction-2.webp')).toHaveValue('2');
  await b.route('**/_koottu/file/**', async (route) => {
    if (route.request().method() === 'PUT')
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Connection interrupted' }),
      });
    else await route.continue();
  });
  await modal(b).getByRole('button', { name: 'Save notes' }).click();
  await expect(modal(b).getByRole('alert')).toContainText('Connection interrupted');
  await expect(a.getByRole('button', { name: 'Page 2 requested' })).toBeVisible();
  await b.unroute('**/_koottu/file/**');
  await modal(b).getByRole('button', { name: 'Save notes' }).click();
  await expect(modal(b)).toHaveCount(0);
  await expect(a.getByText('3 pages available', { exact: true })).toBeVisible({ timeout: 12000 });
  await expect(a.getByRole('button', { name: 'Page 2 requested' })).toHaveCount(0);
  await a.getByRole('button', { name: 'Lens formula derivation', exact: true }).click();
  for (const p of [a, b]) {
    await p.reload();
    await expect(p.locator('.reader-head strong')).toHaveText(['Page 1', 'Page 2', 'Page 3']);
    await expect(p.getByRole('heading', { name: 'Lens formula derivation' })).toBeVisible();
  }
  await a.getByRole('button', { name: 'Zoom in', exact: true }).first().click();
  await modal(a).getByRole('button', { name: 'Zoom in further' }).click();
  await expect(modal(a)).toContainText('200%');
  expect(errors).toEqual([]);
  await ctx.close();
});
async function choose(page, kind, value) {
  await modal(page).getByRole('button', { name: value, exact: true }).click();
  await expect(modal(page).getByLabel(kind + ' name')).toHaveValue(value);
  await modal(page)
    .getByRole('button', { name: 'Add ' + kind.toLowerCase(), exact: true })
    .click();
  await expect(modal(page)).toHaveCount(0);
}
test('fresh creation and NCERT suggestions respect each subject and chapter', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Create a study group' })).toBeVisible();
  await expect(page.getByText('Ray Optics', { exact: true })).toHaveCount(0);
  await page.getByLabel('Display name').fill('Student');
  await page.getByLabel('Notebook name').fill('PCMB');
  await page.getByRole('button', { name: 'Create notebook', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Add your first subject' })).toBeVisible();
  const cases = [
    ['Chemistry', 'Electrochemistry', 'Nernst equation', 10],
    ['Biology', 'Ecosystem', 'Energy flow', 13],
    ['Mathematics', 'Matrices', 'Matrix multiplication', 13],
    ['Physics', 'Wave Optics', 'Young’s double-slit experiment', 14],
  ];
  for (const [subject, chapter, topic, count] of cases) {
    await page.getByRole('complementary').getByRole('button', { name: 'Add subject' }).click();
    await choose(page, 'Subject', subject);
    await page.getByRole('main').getByRole('button', { name: 'Add chapter' }).click();
    await expect(modal(page).locator('fieldset button')).toHaveCount(count);
    if (subject !== 'Physics')
      await expect(modal(page).getByRole('button', { name: /ray optics/i })).toHaveCount(0);
    await choose(page, 'Chapter', chapter);
    await page.getByRole('main').getByRole('button', { name: 'Add topic', exact: true }).first().click();
    await expect(modal(page).getByRole('button', { name: 'Refraction', exact: true })).toHaveCount(0);
    await choose(page, 'Topic', topic);
    await expect(page.getByRole('button', { name: topic, exact: true })).toBeVisible();
  }
  await page.getByRole('complementary').getByRole('button', { name: 'Add subject' }).click();
  await add(page, 'Subject', 'Art');
  await page.getByRole('main').getByRole('button', { name: 'Add chapter' }).click();
  await expect(modal(page).locator('fieldset')).toHaveCount(0);
  await add(page, 'Chapter', 'Electrochemistry');
  await page.getByRole('main').getByRole('button', { name: 'Add topic', exact: true }).first().click();
  await expect(modal(page).getByLabel('Topic name')).toHaveAttribute('placeholder', 'Enter a topic name');
  await expect(modal(page).locator('fieldset')).toHaveCount(0);
  await add(page, 'Topic', 'Sketches');
  await page.getByRole('button', { name: 'New notebook' }).click();
  await modal(page).getByLabel('Notebook name').fill('Fresh again');
  await modal(page).getByRole('button', { name: 'Create notebook', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Add your first subject' })).toBeVisible();
  await expect(page.locator('.tree-group')).toHaveCount(0);
});
test('whole-topic requests accept PDFs through the chapter overview', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Display name').fill('Contributor');
  await page.getByLabel('Notebook name').fill('Chemistry group');
  await page.getByRole('button', { name: 'Create notebook', exact: true }).click();
  for (const [kind, value] of [
    ['Subject', 'Chemistry'],
    ['Chapter', 'Solutions'],
    ['Topic', 'Colligative properties'],
  ]) {
    await page
      .getByRole('main')
      .getByRole('button', { name: 'Add ' + kind.toLowerCase(), exact: true })
      .first()
      .click();
    await choose(page, kind, value);
  }
  await page.getByRole('button', { name: 'Colligative properties', exact: true }).click();
  await page.getByRole('button', { name: 'Request topic notes' }).click();
  await modal(page).getByRole('button', { name: 'Send request' }).click();
  await page.getByRole('button', { name: 'Chapter overview', exact: true }).click();
  await page.getByRole('button', { name: 'Notes requested', exact: true }).click();
  const pdf = Buffer.from(
    '%PDF-1.4\n1 0 obj <</Type/Catalog/Pages 2 0 R>> endobj\n2 0 obj <</Type/Pages/Count 0/Kids[]>> endobj\ntrailer <</Root 1 0 R>>\n%%EOF',
  );
  await modal(page)
    .getByLabel('Choose PDFs')
    .setInputFiles({ name: 'class-notes.pdf', mimeType: 'application/pdf', buffer: pdf });
  await modal(page).getByRole('button', { name: 'Save notes' }).click();
  await expect(page.getByText('1 PDF attached')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Notes requested', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Colligative properties', exact: true }).click();
  await page.getByRole('button', { name: 'class-notes.pdf Open PDF' }).click();
  const href = await modal(page).getByRole('link', { name: 'Open PDF in new tab' }).getAttribute('href');
  const response = await page.request.get(href);
  expect(response.headers()['content-type']).toBe('application/pdf');
  expect(await response.body()).toEqual(pdf);
});

test('the sample demo is isolated and read-only', async ({ page }) => {
  const privateRequests = [];
  page.on('request', (request) => {
    if (request.url().includes('/_koottu/')) privateRequests.push(request.url());
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore demo' }).click();
  await expect(page.getByText('Read-only demo')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ray Optics' })).toBeVisible();
  await page.getByRole('button', { name: 'Refraction at spherical surfaces', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Refraction at spherical surfaces' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add notes', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Request page/ })).toHaveCount(0);
  expect(privateRequests).toEqual([]);
  await page.getByRole('button', { name: 'Exit demo' }).click();
  await expect(page.getByRole('heading', { name: 'Create a study group' })).toBeVisible();
});

test('a group invitation code can be entered without opening its link', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Display name').fill('Study owner');
  await page.getByLabel('Notebook name').fill('Code join group');
  await page.getByRole('button', { name: 'Create notebook', exact: true }).click();
  await page.getByRole('button', { name: 'Invite friends', exact: true }).click();
  const link = await modal(page).getByLabel('Study group invite link').inputValue();
  const code = new URL(link).hash.slice('#join='.length);
  await modal(page).getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Open notebook navigation' }).click();
  await page.getByRole('button', { name: 'Switch notebook, Code join group' }).click();
  await modal(page).getByRole('button', { name: 'Join with invite code' }).click();
  await modal(page).getByLabel('Study group invite code or link').fill(code);
  await modal(page).getByRole('button', { name: 'Join notebook', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Code join group' })).toBeVisible();
});
