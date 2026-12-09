// The dev host: a stand-in for Dialpad, for running the iframe panel locally without Dialpad.
//
// It is a thin wrapper around the SDK's `mountMockHostPage()`. On load it asks the server (in local
// mode) for the iframe panel's page URL with a mock idtoken made by `server/acme_dialpad_rightbar/dialpad/idtoken.py`, and frames it in
// an iframe, at the right sidebar's width or, with `?dpe`, at DPE's, answering the SDK's `init` and
// `get/user` like Dialpad does. Connect opens the fake
// authorize URL in a popup (a page marked as fake, with an Authorize button) and, like the desktop
// app, never replies, so the SDK's polling completes the connection once Authorize is pressed.
// The first of three contacts is open when the iframe panel starts, as when Dialpad opens the iframe panel for a
// contact. The buttons in `dev-host/index.html` cycle to the next contact (sent with `on/contact`,
// without reloading the panel, as Dialpad does for a panel on SDK 0.3.0), step a call through its
// states, and switch light and dark. Above the panel are the header's refresh button, while the
// panel shows it with `showRefreshButton`, and the panel menu the panel set with `setMenu`, whose
// buttons press it or pick an item the way Dialpad's header does. Every toast the panel shows is
// listed under the panel, since Dialpad would show them outside it, and so is the record the panel
// linked, which Dialpad would show as "View <type>" in the panel header. During a call, the More
// Info section stands in for Dialpad's own section of the call's context: its checkbox gives the app
// the `rightbar_replaces_call_context` flag, and with it the section follows what the panel says
// with `setCallContextShown` (chapter 14 of the guide).
// Playwright tests drive the same host through `window.mockHost`.
import {
  makeCall,
  makeContact,
  mountMockHostPage,
  type MockHostPage,
} from '@dialpad/dialapp-external-sdk/testing';

declare global {
  interface Window {
    /** The mock host, for browser tests: `page.evaluate(() => window.mockHost?.received)`. */
    mockHost?: MockHostPage;
  }
}

/** Where the server runs in local mode; the server allows this page's origin by CORS. */
const SERVER = 'http://localhost:8000';

const response = await fetch(`${SERVER}/dev/frame-url`);
const { url } = (await response.json()) as { url: string };

/**
 * The Dialpad contacts the "Change contact" button cycles through. The first is open from the
 * start, so the iframe panel shows a contact as soon as the user connects, like a real Dialpad.
 * The first is also a Dialpad user (`type: 'user'`) at another company, so Dialpad sends that
 * company's id (`companyId`); the others are address book contacts, so theirs is null.
 */
const CONTACTS = [
  makeContact({
    id: '4800000000000001',
    displayName: 'Pat Customer',
    firstName: 'Pat',
    lastName: 'Customer',
    companyName: 'Customer Co',
    jobTitle: 'Buyer',
    primaryPhone: '+1 555 0199',
    phones: ['+1 555 0199'],
    primaryEmail: 'pat@example.com',
    emails: ['pat@example.com'],
    type: 'user',
    companyId: '5100000000000001',
  }),
  makeContact({
    id: '4800000000000002',
    displayName: 'Sam Prospect',
    firstName: 'Sam',
    lastName: 'Prospect',
    companyName: 'Prospect Inc',
    jobTitle: 'Founder',
    primaryPhone: '+1 555 0142',
    phones: ['+1 555 0142', '+1 555 0143'],
    primaryEmail: 'sam@example.com',
    emails: ['sam@example.com'],
  }),
  makeContact({
    id: '4800000000000003',
    displayName: 'Robin Partner',
    firstName: 'Robin',
    lastName: 'Partner',
    companyName: 'Partner LLC',
    jobTitle: null,
    primaryPhone: '+1 555 0177',
    phones: ['+1 555 0177'],
    primaryEmail: 'robin@example.com',
    emails: ['robin@example.com', 'robin@partner.example.com'],
  }),
];

/** Which of `CONTACTS` the host currently has open. */
let contactIndex = 0;

/**
 * The panel's width: the right sidebar's default, or with `?dpe` in the URL Dialpad Everywhere's
 * 250 pixels, where the app's CSS scales itself down.
 */
const dpe = new URLSearchParams(window.location.search).has('dpe');
const panelName = dpe ? 'DPE (250 px)' : 'right sidebar (318 px)';
const panelNameElement = document.getElementById('panel-name');
if (panelNameElement) {
  panelNameElement.textContent = panelName;
}

const host = mountMockHostPage({
  src: url,
  container: document.getElementById('panel') ?? undefined,
  contact: CONTACTS[contactIndex],
  width: dpe ? 250 : 318,
});

window.mockHost = host;

/**
 * The states the "Change call state" button steps a call through, in order: ringing, connected and
 * ended (`hangup`, which is what Dialpad sends). After ended, the next click is a new call
 * ringing: Dialpad never reports "no call" once a call has been reported, so neither does this.
 */
const CALL_STATES = ['ringing', 'connected', 'hangup'] as const;

/**
 * Every call the button sends came in through a main line, so it carries the id of the call that
 * first came in there (`entryPointCallId`), as Dialpad sends it for such a call.
 */
const ENTRY_POINT_CALL_ID = '6100000000000001';

/** Which of `CALL_STATES` the host last sent; -1 until the first click, when there is no call. */
let callStateIndex = -1;

/**
 * The contact of the current call. A new call takes the contact open when it starts, as Dialpad
 * opens the caller's contact in the right bar. Pressing "Change contact" during the call then makes
 * the iframe panel's contact differ from the call's, so the iframe panel shows both.
 */
let callContact = CONTACTS[0];

/**
 * The first call's id. Each new call gets the next one, as each call in Dialpad has its own id, so
 * what the panel says about one call's context doesn't carry over to the next.
 */
const FIRST_CALL_ID = 6_100_000_000_000_101;

/** The id of the current call, or of the next one before the first click. */
let callId = String(FIRST_CALL_ID);

/** How many calls the button has started. */
let callCount = 0;

/**
 * What the More Info section shows during a call: the context an AI agent on the call left when it
 * handed the call over. Dialpad lets a flagged app's panel replace only context like this, which a
 * call service left; More Info keeps context from anywhere else, such as an IVR.
 */
const MORE_INFO: readonly (readonly [string, string])[] = [
  ['Reason', 'Billing question'],
  ['Summary', 'Asks why the last invoice is higher'],
];

/** The theme the host is showing; the toggle button flips it. */
let mode: 'light' | 'dark' = 'light';

/** Redraw the list of toasts under the panel from what the mock host has received. */
function showToasts(): void {
  const list = document.getElementById('toasts');
  if (!list) {
    return;
  }
  list.replaceChildren(
    ...host.received.toasts.map((toast) => {
      const item = document.createElement('li');
      // textContent, never innerHTML: the text comes from the app in the iframe.
      item.textContent = `${toast.type}: ${toast.text}`;
      return item;
    }),
  );
}

/**
 * Redraw the record the panel linked, as the link Dialpad's header button would open, or "None".
 * Only an http(s) URL becomes a link, since the URL comes from the app in the iframe.
 */
function showLinkedRecord(): void {
  const element = document.getElementById('linked-record');
  if (!element) {
    return;
  }
  const record = host.received.linkedRecord;
  if (!record) {
    element.textContent = 'None';
    return;
  }
  const label = `View ${record.type}`;
  // The URL constructor rather than `URL.canParse`, which Chrome added only in 120.
  let isWebUrl = false;
  try {
    isWebUrl = ['http:', 'https:'].includes(new URL(record.url).protocol);
  } catch {
    // Not a URL; shown as text below.
  }
  if (!isWebUrl) {
    element.textContent = `${label}: ${record.url}`;
    return;
  }
  const link = document.createElement('a');
  link.href = record.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = label;
  element.replaceChildren(link, ` (${record.url})`);
}

/**
 * Redraw the panel menu from what the panel set: a button per item, labelled with the item's label,
 * which picks it the way Dialpad's menu does, "None" for an empty menu, or "Not set" before the
 * panel's first `setMenu` (Dialpad then shows no menu for a panel on this SDK).
 */
function showPanelMenu(): void {
  const element = document.getElementById('panel-menu');
  if (!element) {
    return;
  }
  const items = host.received.menu;
  if (items === null) {
    element.textContent = 'Not set';
    return;
  }
  if (items.length === 0) {
    element.textContent = 'None';
    return;
  }
  // The mock host keeps only the items Dialpad would, so each has an id and a label.
  element.replaceChildren(
    ...items.map((item) => {
      const button = document.createElement('button');
      button.type = 'button';
      // textContent, never innerHTML: the label comes from the app in the iframe.
      button.textContent = `${item.label} from Dialpad's menu`;
      button.addEventListener('click', () => {
        host.selectMenuItem(item.id);
      });
      return button;
    }),
  );
}

/**
 * Redraw the header's refresh button: a button while the panel shows it, which presses it the way
 * Dialpad's does (the SDK reloads the contact and the panel looks it up again), or "Hidden".
 */
function showRefreshButton(): void {
  const element = document.getElementById('refresh-button');
  if (!element) {
    return;
  }
  if (!host.received.refreshButtonShown) {
    element.textContent = 'Hidden';
    return;
  }
  if (element.querySelector('button')) {
    return;
  }
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = "Refresh Contact from Dialpad's header";
  button.addEventListener('click', () => {
    host.trigger('refresh_contact');
  });
  element.replaceChildren(button);
}

/**
 * Redraw More Info as Dialpad would: "No call" without a ringing or connected call, and otherwise
 * the call's context, unless the app has the flag (the checkbox) and the panel's latest answer
 * says it shows this call's context. The mock host keeps that answer, and forgets it when the
 * panel reloads, as Dialpad does. Without the flag the answer changes nothing, as in Dialpad.
 */
function showMoreInfo(): void {
  const element = document.getElementById('more-info');
  if (!element) {
    return;
  }
  const state = CALL_STATES[callStateIndex];
  if (state === undefined || state === 'hangup') {
    element.textContent = 'No call';
    return;
  }
  const flag = document.getElementById('replaces-call-context');
  const flagged = flag instanceof HTMLInputElement && flag.checked;
  const answer = host.received.callContextShown;
  if (flagged && answer?.shown === true && answer.callId === callId) {
    element.textContent = "Hidden: the panel shows this call's context";
    return;
  }
  const list = document.createElement('dl');
  for (const [term, detail] of MORE_INFO) {
    const termElement = document.createElement('dt');
    termElement.textContent = term;
    const detailElement = document.createElement('dd');
    detailElement.textContent = detail;
    list.append(termElement, detailElement);
  }
  element.replaceChildren(list);
}

// The mock host's own listener (added by `mountMockHostPage`) runs first and records the toast,
// the linked record, the refresh button, the menu or the call context answer, so by the time these
// run `host.received` is current.
window.addEventListener('message', showToasts);
window.addEventListener('message', showLinkedRecord);
window.addEventListener('message', showRefreshButton);
window.addEventListener('message', showPanelMenu);
window.addEventListener('message', showMoreInfo);
document
  .getElementById('replaces-call-context')
  ?.addEventListener('change', showMoreInfo);

/** Run `handler` when the dev host's button with this id is clicked. */
function onClick(id: string, handler: () => void): void {
  document.getElementById(id)?.addEventListener('click', handler);
}

onClick('change-contact', () => {
  contactIndex = (contactIndex + 1) % CONTACTS.length;
  const contact = CONTACTS[contactIndex];
  if (contact) {
    host.sendContact(contact);
  }
});
onClick('change-call-state', () => {
  callStateIndex = (callStateIndex + 1) % CALL_STATES.length;
  const state = CALL_STATES[callStateIndex];
  if (state) {
    if (state === 'ringing') {
      callContact = CONTACTS[contactIndex];
      callId = String(FIRST_CALL_ID + callCount);
      callCount += 1;
    }
    host.sendCall(
      makeCall({
        state,
        id: callId,
        contact: callContact,
        entryPointCallId: ENTRY_POINT_CALL_ID,
      }),
    );
    showMoreInfo();
  }
});
onClick('toggle-theme', () => {
  mode = mode === 'light' ? 'dark' : 'light';
  host.setTheme({ mode });
});
