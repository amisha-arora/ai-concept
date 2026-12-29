import { test, expect } from '@playwright/test';

test.describe('keyboard navigation and modal focus behavior', () => {
  test('tab moves focus through interactive controls on the homepage', async ({ page }) => {
    await page.goto('http://localhost:3000/');

    await page.keyboard.press('Tab');
    const firstFocused = await page.evaluate(() => document.activeElement?.tagName);
    expect(firstFocused).not.toBe('BODY');

    // Collect the sequence of focused element IDs / tags over a few Tab presses
    const focusOrder: string[] = [];
    for (let i = 0; i < 6; i++) {
      const id = await page.evaluate(() => {
        const el = document.activeElement;
        return el ? `${el.tagName}${el.id ? '#' + el.id : ''}` : 'NONE';
      });
      focusOrder.push(id);
      await page.keyboard.press('Tab');
    }

    console.log('Focus order:', focusOrder);
    expect(focusOrder.length).toBeGreaterThan(0);
  });

  test('modal opens with keyboard, moves focus inside, and restores focus on Escape', async ({ page }) => {
    await page.goto('http://localhost:3000/');

    const openBtn = page.locator('#open-modal');
    await openBtn.focus();
    await page.keyboard.press('Enter');

    // Check that focus moved into a dialog/modal container (if implemented)
    const focusInsideModal = await page.evaluate(() => {
      const active = document.activeElement;
      return Boolean(active?.closest('[role="dialog"], dialog, .modal'));
    });

    await page.keyboard.press('Escape');

    const returnedToTrigger = await page.evaluate(
      () => document.activeElement?.id === 'open-modal'
    );

    console.log({ focusInsideModal, returnedToTrigger });
    // These will flag real accessibility gaps on the broken demo site:
    expect(focusInsideModal).toBe(true);
    expect(returnedToTrigger).toBe(true);
  });
});
