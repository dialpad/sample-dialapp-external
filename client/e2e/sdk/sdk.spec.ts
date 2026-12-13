// Real-browser tests of the iframe panel and the SDK against the dev host, in Chromium. See README.md in
// this folder: they are not part of the template.
//
// The Playwright config starts the server in local mode and Vite. Every test opens the dev host
// (a stand-in for Dialpad, drawn by the SDK) with Playwright's clock installed, so waiting for the
// SDK's polling and timeouts costs no real time. Tests find what the host shows with Playwright's
// role queries, by the names of the host's sections, and check what the mock host recorded
// (`window.mockHost`) with the SDK's assertions on its `expect`.
import {
  authorizeInPopup,
  expect,
} from '@dialpad/dialapp-external-sdk/testing/playwright';
import { test, type FrameLocator, type Page } from '@playwright/test';

/** Where the server runs in local mode. */
const SERVER = 'http://localhost:8000';

/**
 * Open the dev host with Playwright's clock installed and wait for the iframe panel's Connect gate.
 *
 * Starts from a fresh browser context, so the user is not connected (no cookie). Returns the
 * iframe panel for queries; the clock is paused until a test moves it.
 */
async function openDevPage(page: Page): Promise<FrameLocator> {
  await page.clock.install();
  await page.goto('/dev-host/');
  const panel = page.frameLocator('iframe');
  await expect(panel.getByTestId('connect-gate')).toBeVisible();
  return panel;
}

/**
 * Click Connect and return the popup Dialpad opens for the authorize URL.
 *
 * The popup shows the fake OAuth page and stays open until Authorize is pressed. The iframe panel shows
 * "Waiting for you to finish connecting" meanwhile.
 */
async function startConnect(page: Page, panel: FrameLocator): Promise<Page> {
  const popup = page.waitForEvent('popup');
  await panel.getByTestId('connect-button').click();
  return popup;
}

/**
 * Finish Connect the way the desktop app does, by polling: press Authorize, wait for the popup to
 * close itself, then move the clock to the SDK's first poll (7 seconds after Connect).
 *
 * When it returns, the server has handed the finished OAuth to that poll and the iframe panel shows the
 * connected view.
 */
async function authorizeAndPoll(
  page: Page,
  panel: FrameLocator,
  authWindow: Page,
): Promise<void> {
  // The clock acts on every page in the context, so don't move it while the popup is closing:
  // `authorizeInPopup` returns once the popup has closed.
  await authorizeInPopup(authWindow);
  await page.clock.runFor(7_000);
  await expect(panel.getByTestId('connected-view')).toBeVisible();
}

/** Press the dev host's Change contact, and wait for the panel to show that contact Acme'd. */
async function changeContactTo(
  page: Page,
  panel: FrameLocator,
  name: string,
): Promise<void> {
  await page.getByRole('button', { name: 'Change contact' }).click();
  await expect(panel.getByTestId('acme-contact')).toContainText(`Acme ${name}`);
}

/** The dev host's menu buttons while the user is connected, in order. */
const CONNECTED_MENU = [
  "Rematch from Dialpad's menu",
  "Create Task from Dialpad's menu",
  "Disconnect from Dialpad's menu",
];

test('connect by polling, reconnect on first paint, then disconnect', async ({
  page,
}) => {
  // First open, not connected: the panel sets an empty menu.
  const panel = await openDevPage(page);
  await expect(page.getByRole('status', { name: 'Panel menu' })).toHaveText(
    'None',
  );

  // Connect opens the fake authorize page in a popup. The dev host never replies, so the SDK's
  // polling (first check after 7 seconds) completes it once Authorize is pressed.
  const authWindow = await startConnect(page, panel);
  await expect(authWindow.getByRole('note')).toContainText('fake OAuth page');
  await expect(panel.getByTestId('connect-waiting')).toContainText('Waiting');
  await authorizeAndPoll(page, panel, authWindow);
  await expect(
    page.getByRole('list', { name: 'Toasts' }).getByRole('listitem'),
  ).toHaveText(['success: Connected to Acme CRM']);
  // Connected, the panel's menu is Rematch, Create Task and Disconnect.
  await expect(
    page.getByRole('status', { name: 'Panel menu' }).getByRole('button'),
  ).toHaveText(CONNECTED_MENU);
  await expect(panel.getByTestId('user-card')).toContainText('Jane Agent');
  // The server's demo call to Dialpad's API is skipped in local mode, and the card says so.
  await expect(panel.getByTestId('dialpad-api-card')).toContainText(
    'Skipped in local mode',
  );

  // Data flows from the host to the iframe panel: the contact open in the dev host, shown Acme'd, is
  // there as soon as the user is connected, and its record is linked back to the host. Changing
  // contact cycles through three and wraps, and the link follows. The panel isn't reloaded: it sent
  // `init` once, and the Disconnect confirmation left open before the changes is still open.
  const contact = panel.getByTestId('acme-contact');
  await expect(contact).toContainText('Acme Pat Customer');
  await expect(
    page.getByRole('status', { name: 'Linked record' }).getByRole('link'),
  ).toHaveAttribute('href', /\/records\/4800000000000001$/);
  await panel.getByTestId('disconnect-button').click();
  await changeContactTo(page, panel, 'Sam Prospect');
  await expect(
    page.getByRole('status', { name: 'Linked record' }).getByRole('link'),
  ).toHaveAttribute('href', /\/records\/4800000000000002$/);
  await changeContactTo(page, panel, 'Robin Partner');
  await changeContactTo(page, panel, 'Pat Customer');
  await expect(panel.getByTestId('disconnect-confirm')).toBeVisible();
  await expect(page).toHavePanelInits(1);
  await panel.getByTestId('disconnect-cancel').click();

  // A new iframe (the dev host reloaded) carries the cookie, so the first paint is connected.
  await page.reload();
  await expect(panel.getByTestId('connected-view')).toBeVisible();
  await expect(panel.getByTestId('connect-gate')).toHaveCount(0);
  // The reloaded panel sets its menu again, since Dialpad forgets it on reload.
  await expect(
    page.getByRole('status', { name: 'Panel menu' }).getByRole('button'),
  ).toHaveText(CONNECTED_MENU);

  // Disconnect, with inline confirmation: the record is unlinked and the menu is empty again.
  await panel.getByTestId('disconnect-button').click();
  await panel.getByTestId('disconnect-confirm').click();
  await expect(panel.getByTestId('connect-gate')).toBeVisible();
  await expect(page.getByRole('status', { name: 'Linked record' })).toHaveText(
    'None',
  );
  await expect(page.getByRole('status', { name: 'Panel menu' })).toHaveText(
    'None',
  );
});

test("calls reach the iframe panel, with the call's contact when it differs", async ({
  page,
}) => {
  const panel = await openDevPage(page);
  await authorizeAndPoll(page, panel, await startConnect(page, panel));

  // Pat, the contact open from the start, is a Dialpad user at another company, so the contact
  // carries that company's id, which reaches the server with the rest of the contact.
  const contact = panel.getByTestId('acme-contact');
  await expect(contact.locator('dt:text-is("companyId") + dd')).toHaveText(
    'Acme 5100000000000001',
  );

  // The button steps a call through ringing, connected and ended; the next click is a new call.
  const call = panel.getByTestId('call-card');
  const nextCallState = page.getByRole('button', { name: 'Change call state' });
  await expect(call).toContainText('No active call');
  await nextCallState.click();
  await expect(call).toContainText('Ringing');
  await expect(call).toContainText('Entry point call 6100000000000001');

  // The call's contact is the one open when it started, so while they are the same person there is
  // one contact section. Changing the iframe panel's contact mid-call shows both; changing it back hides
  // the call's again.
  const callContact = panel.getByTestId('call-contact');
  await expect(callContact).toHaveCount(0);
  await page.getByRole('button', { name: 'Change contact' }).click();
  await expect(contact).toContainText('Acme Sam Prospect');
  // Sam is an address book contact: Dialpad sends no company id, so there is no companyId row.
  await expect(contact.locator('dt:text-is("companyId")')).toHaveCount(0);
  await expect(callContact).toContainText('Acme Pat Customer');
  await page.getByRole('button', { name: 'Change contact' }).click();
  await page.getByRole('button', { name: 'Change contact' }).click();
  await expect(contact).toContainText('Acme Pat Customer');
  await expect(callContact).toHaveCount(0);

  await nextCallState.click();
  await expect(call).toContainText('Connected');
  await nextCallState.click();
  await expect(call).toContainText('Ended');
  await nextCallState.click();
  await expect(call).toContainText('Ringing');
});

/** The dev host's text in More Info while the panel's answer hides it. */
const MORE_INFO_HIDDEN = "Hidden: the panel shows this call's context";

/**
 * Open the dev host, connect, and start a ringing call (More Info shows once it connects).
 * Returns the panel, its More Info button, the dev host's More Info section and flag checkbox,
 * and its Change call state button.
 */
async function startCallForMoreInfo(page: Page) {
  const panel = await openDevPage(page);
  await authorizeAndPoll(page, panel, await startConnect(page, panel));
  const toggle = panel.getByTestId('more-info-toggle');
  const moreInfo = page.getByRole('status', { name: 'More Info' });
  const flag = page.getByLabel(
    'The app has the rightbar_replaces_call_context flag',
  );
  const nextCallState = page.getByRole('button', { name: 'Change call state' });

  // No call, so no button, and Dialpad has no More Info to show.
  await expect(toggle).toHaveCount(0);
  await expect(moreInfo).toHaveText('No call');
  // A ringing call: the panel offers to hide More Info, but Dialpad shows More Info only for a
  // connected call, so it has none to show yet.
  await nextCallState.click();
  await expect(moreInfo).toHaveText('No call');
  await expect(toggle).toHaveText('Hide More info');
  return { panel, toggle, moreInfo, flag, nextCallState };
}

test("the panel's More Info button hides Dialpad's More Info only for a flagged app", async ({
  page,
}) => {
  const { toggle, moreInfo, flag, nextCallState } =
    await startCallForMoreInfo(page);

  // Connected: More Info shows the call's context.
  await nextCallState.click();
  await expect(moreInfo).toContainText('Billing question');

  // Without the flag, Dialpad takes the panel's answer but keeps More Info.
  await toggle.click();
  await expect(toggle).toHaveText('Show More info');
  await expect(page).toHaveCallContextShown({
    callId: '6100000000000101',
    shown: true,
  });
  await expect(moreInfo).toContainText('Billing question');

  // With the flag, the same answer hides it, and the panel's button shows and hides it.
  await flag.check();
  await expect(moreInfo).toHaveText(MORE_INFO_HIDDEN);
  await toggle.click();
  await expect(toggle).toHaveText('Hide More info');
  await expect(moreInfo).toContainText('Billing question');
  await toggle.click();
  await expect(moreInfo).toHaveText(MORE_INFO_HIDDEN);

  // Taking the flag away shows it again.
  await flag.uncheck();
  await expect(moreInfo).toContainText('Billing question');
});

test("Dialpad's More Info shows again on a new call and after the panel reloads", async ({
  page,
}) => {
  const { panel, toggle, moreInfo, flag, nextCallState } =
    await startCallForMoreInfo(page);
  await flag.check();
  await toggle.click();
  await expect(moreInfo).toHaveText('No call');

  // The answer holds while the call connects, and goes with the call when it ends.
  await nextCallState.click();
  await expect(panel.getByTestId('call-card')).toContainText('Connected');
  await expect(moreInfo).toHaveText(MORE_INFO_HIDDEN);
  await nextCallState.click();
  await expect(toggle).toHaveCount(0);
  await expect(moreInfo).toHaveText('No call');

  // A new call has its own id, so More Info shows until the panel answers for that call.
  await nextCallState.click();
  await expect(toggle).toHaveText('Hide More info');
  await expect(moreInfo).toHaveText('No call');
  await nextCallState.click();
  await expect(moreInfo).toContainText('Billing question');
  await toggle.click();
  await expect(moreInfo).toHaveText(MORE_INFO_HIDDEN);

  // Dialpad forgets the answer when the panel reloads, and the panel starts again from Hide.
  await panel.locator('body').evaluate(() => {
    window.location.reload();
  });
  await expect(toggle).toHaveText('Hide More info');
  await expect(moreInfo).toContainText('Billing question');
  await expect(page).toHaveCallContextShown(null);
});

test('opened outside Dialpad, the iframe panel asks to be opened from Dialpad', async ({
  page,
  request,
}) => {
  // The server's page URL with a mock idtoken, opened directly instead of inside the dev host.
  const response = await request.get(`${SERVER}/dev/frame-url`);
  const { url } = (await response.json()) as { url: string };

  await page.goto(url);

  await expect(page.getByTestId('bootstrap-error')).toHaveText(
    'Open this panel from Dialpad.',
  );
  await expect(page.getByTestId('connect-gate')).toHaveCount(0);
});

test('Connect that is never completed times out and the panel menu stays empty', async ({
  page,
}) => {
  const panel = await openDevPage(page);

  // Authorize is never pressed, so the OAuth round trip never finishes.
  const authWindow = await startConnect(page, panel);
  await expect(authWindow.getByRole('note')).toContainText('fake OAuth page');
  await expect(panel.getByTestId('connect-waiting')).toContainText('Waiting');

  await page.clock.runFor(125_000);

  await expect(panel.getByTestId('connect-error')).toContainText(
    "didn't respond in time",
  );
  await expect(panel.getByTestId('connect-button')).toHaveText('Try again');
  await expect(panel.getByTestId('connect-waiting')).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Panel menu' })).toHaveText(
    'None',
  );
});

test("Disconnect from Dialpad's iframe panel menu shows the Connect gate", async ({
  page,
}) => {
  const panel = await openDevPage(page);
  await authorizeAndPoll(page, panel, await startConnect(page, panel));
  await expect(
    page.getByRole('status', { name: 'Panel menu' }).getByRole('button'),
  ).toHaveText(CONNECTED_MENU);

  const disconnectCalled = page.waitForRequest(
    (req) =>
      req.method() === 'POST' && req.url().endsWith('/dialpad/ext-disconnect'),
  );
  await page
    .getByRole('button', { name: "Disconnect from Dialpad's menu" })
    .click();
  await disconnectCalled;

  await expect(panel.getByTestId('connect-gate')).toBeVisible();
  await expect(panel.getByTestId('connected-view')).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Panel menu' })).toHaveText(
    'None',
  );
  await expect(
    page.getByRole('list', { name: 'Toasts' }).getByRole('listitem'),
  ).toHaveText([
    'success: Connected to Acme CRM',
    'info: Disconnected from Acme CRM',
  ]);
});

test("Rematch and Create Task from Dialpad's menu say they aren't implemented", async ({
  page,
}) => {
  const panel = await openDevPage(page);
  await authorizeAndPoll(page, panel, await startConnect(page, panel));
  await expect(
    page.getByRole('status', { name: 'Panel menu' }).getByRole('button'),
  ).toHaveText(CONNECTED_MENU);

  await page
    .getByRole('status', { name: 'Panel menu' })
    .getByRole('button', { name: "Rematch from Dialpad's menu" })
    .click();
  await page
    .getByRole('status', { name: 'Panel menu' })
    .getByRole('button', { name: "Create Task from Dialpad's menu" })
    .click();

  await expect(
    page.getByRole('list', { name: 'Toasts' }).getByRole('listitem'),
  ).toHaveText([
    'success: Connected to Acme CRM',
    "info: Rematch isn't implemented in this sample app",
    "info: Create Task isn't implemented in this sample app",
  ]);
  await expect(panel.getByTestId('connected-view')).toBeVisible();
  await expect(
    page.getByRole('status', { name: 'Panel menu' }).getByRole('button'),
  ).toHaveText(CONNECTED_MENU);
});

test("Refresh Contact from Dialpad's header looks the open contact up again, after a contact change too, while connected", async ({
  page,
}) => {
  const refreshButton = page.getByRole('status', { name: 'Refresh button' });
  const panel = await openDevPage(page);
  await expect(refreshButton).toHaveText('Hidden');
  await authorizeAndPoll(page, panel, await startConnect(page, panel));
  await expect(panel.getByTestId('acme-contact')).toContainText(
    'Acme Pat Customer',
  );
  await changeContactTo(page, panel, 'Sam Prospect');

  // The first press after the contact change looks the new contact up.
  const lookedUpAgain = page.waitForRequest(
    (req) =>
      req.method() === 'POST' &&
      req.url().endsWith('/api/contact') &&
      (req.postData() ?? '').includes('4800000000000002'),
  );
  await refreshButton
    .getByRole('button', { name: "Refresh Contact from Dialpad's header" })
    .click();
  await lookedUpAgain;
  await expect(panel.getByTestId('acme-contact')).toContainText(
    'Acme Sam Prospect',
  );
  await expect(
    page.getByRole('list', { name: 'Toasts' }).getByRole('listitem'),
  ).toHaveText(['success: Connected to Acme CRM']);

  await page
    .getByRole('button', { name: "Disconnect from Dialpad's menu" })
    .click();
  await expect(panel.getByTestId('connect-gate')).toBeVisible();
  await expect(refreshButton).toHaveText('Hidden');
});

test('a failed contact lookup shows an error toast as well as the message in the panel', async ({
  page,
}) => {
  const panel = await openDevPage(page);
  await authorizeAndPoll(page, panel, await startConnect(page, panel));
  await expect(panel.getByTestId('acme-contact')).toContainText(
    'Acme Pat Customer',
  );

  await page.route('**/api/contact', (route) =>
    route.fulfill({ status: 500, json: { code: 'oops', message: 'oops' } }),
  );
  await page.getByRole('button', { name: 'Change contact' }).click();

  await expect(panel.getByTestId('acme-contact')).toContainText(
    "Couldn't load the contact",
  );
  await expect(
    page.getByRole('list', { name: 'Toasts' }).getByRole('listitem'),
  ).toHaveText([
    'success: Connected to Acme CRM',
    "error: Couldn't load the contact from Acme CRM",
  ]);
});
