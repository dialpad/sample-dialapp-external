# 14. Use features Dialpad turns on for your app

Some features of Dialpad's right sidebar work only for an app that Dialpad has
turned them on for, with a flag on the app's OAuth app. Most apps need none of
them. Read this chapter only if Dialpad has turned one on for your app, or you
plan to ask for one.

These features have their own entry point in the SDK,
`@dialpad/dialapp-external-sdk/restricted`. Each function takes the panel, the
`Rightbar` that `createRightbar()` returns, as its first argument. Its
documentation in the SDK names the flag it needs and says what Dialpad does
without it. Ask your Dialpad contact for a flag as you ask for your app
([Get your app from Dialpad](02-run-the-demo.md#get-your-app-from-dialpad)),
and say what your panel does with it.

This chapter covers one feature: hiding Dialpad's More Info section while your
panel shows the call's context.

## Tell Dialpad your panel shows the call's context

During a call, Dialpad's right sidebar has a **More Info** section with the
call's context: what Dialpad knows about the call from before it reached the
user. If your panel shows that context itself, the user reads it twice.
`setCallContextShown()` tells Dialpad whether your panel shows the context of a
call, so Dialpad can leave out More Info for it:

```ts
import type { Rightbar } from "@dialpad/dialapp-external-sdk";
import { setCallContextShown } from "@dialpad/dialapp-external-sdk/restricted";

// What createRightbar() returned (chapter 4).
declare const rightbar: Rightbar;

const callId = rightbar.state.call?.id;
if (callId) {
  // true once the panel shows this call's context; false when it has none.
  await setCallContextShown(rightbar, callId, true);
}
```

| What             | Details                                                      |
| ---------------- | ------------------------------------------------------------ |
| Flag             | `rightbar_replaces_call_context`                             |
| Message          | `set/call_context_shown`, with `{ call_id, shown }`          |
| The promise      | Resolves once Dialpad accepts the answer                     |
| In the mock host | `host.received.callContextShown`, the latest accepted answer |

What Dialpad does with the answer:

- **With the flag**, Dialpad keeps your panel's latest answer, whichever call
  it's for, and leaves out More Info while that answer is `true` for the call on
  screen. With `false`, an answer for another call, or before the panel answers,
  More Info shows.
- **Only for a call service's context.** Dialpad leaves out More Info only for
  context that a call service on the call, such as an AI agent, left when it
  handed the call over. Context from anywhere else, such as an IVR, keeps More
  Info, since your panel doesn't show it.
- **For each hand-over.** Dialpad ties the answer to the context the call has
  when the answer arrives, or to the first context that arrives after it. When a
  later hand-over brings new context, More Info shows again until your panel
  answers again.
- **Only while your panel works.** More Info shows while the user has removed
  your panel's section from the sidebar, and while your panel loads or after it
  fails to load.
- **For each panel load.** Dialpad forgets the answer when your panel reloads,
  so answer again each time it starts.
- **Without the flag**, Dialpad accepts the answer and the promise resolves, but
  More Info always shows. Your panel can't tell whether it has the flag.
- **Errors.** The promise rejects when Dialpad refuses the answer, for example
  with `NOT_FOUND` for an empty call ID, or doesn't answer within 5 seconds. A
  Dialpad without this message answers `PATH_NOT_FOUND`. A refused answer
  leaves Dialpad's previous answer in place. If your panel hasn't answered `true`
  for the call, More Info shows and the user loses nothing. If it has, More Info
  can stay hidden while your panel no longer shows the context, so log the error
  and send the answer again.

## When your panel needs it

A call service on the call, such as an AI agent, can leave the call's context
with Dialpad when it hands the call over to the user, and Dialpad shows it in
More Info. If your panel shows the same context, the user reads it twice. With
the `rightbar_replaces_call_context` flag, your panel answers `true` once it
shows the context for the call, and Dialpad leaves out More Info. For a call it
has no context for, the panel answers `false`, and More Info shows.

## In this demo

The demo has no call context to show, so it leaves the answer to the user. While
a call rings or is connected, the call card has a **Hide More info** button. It
answers `true` for the call and turns into **Show More info**, which answers
`false`. The label says what the panel last answered, not what Dialpad shows,
since the panel can't see its flags.

| File                                                   | What it does here                                                                    | In a real app                                                                                                       |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `client/src/demo/MoreInfoToggle.vue`                   | The button, and its call to `setCallContextShown()`                                  | Delete it, and answer from your own code once your panel shows the call's context ([below](#answer-from-your-code)) |
| `client/src/ConnectedView.vue`                         | Puts the button in the call card                                                     | Shows your own content                                                                                              |
| `client/src/examples/CallCard.vue`                     | The call, with a slot under its details that holds the button                        | Keep it, or delete it if your panel doesn't show the call                                                           |
| `client/dev-host/`                                     | The SDK's dev host: a More Info section, and a checkbox that gives the app the flag  | Keep it only if you keep local mode                                                                                 |
| `client/src/App.test.ts`, `client/e2e/sdk/sdk.spec.ts` | Test the button against the mock host, and in the dev host with and without the flag | Test your own answers the same way, with `host.received.callContextShown` ([chapter 10](10-test-your-app.md))       |

To try it, open the [dev host](02-run-the-demo.md#run-it-locally), connect,
press **Change call state** twice to connect a call, and press **Hide More
info** in the panel. Like Dialpad, the dev host shows More Info only for a
connected call while the call's contact is open. More Info stays until you tick
the flag's checkbox. Then the button hides and shows it.

Two more controls follow Dialpad's rules for the answer. Dialpad takes it only
for context that a call service left, so with **The call's context came from**
set to an IVR, More Info shows whatever the panel answers. An answer also counts
only until the call's next call service return, so **New call service return**
shows More Info again until the panel answers again.

In a Playwright test, read the section with
`page.getByRole("status", { name: "More Info" })`, and check the panel's latest
answer with `await expect(page).toHaveCallContextShown({ callId, shown: true })`,
using the `expect` from `@dialpad/dialapp-external-sdk/testing/playwright`
([chapter 10](10-test-your-app.md#test-in-a-real-browser)).

### Answer from your code

A real app answers once its panel shows the call's context, not when the user
asks. For example, with functions of your own that fetch the call's context and
show it:

```ts
import type { Rightbar } from "@dialpad/dialapp-external-sdk";
import { setCallContextShown } from "@dialpad/dialapp-external-sdk/restricted";

// What createRightbar() returned (chapter 4).
declare const rightbar: Rightbar;
// Your code: the call's context as your app keeps it.
type CallContext = { summary: string };
// Your code: fetches the call's context, or null if it has none.
declare function fetchCallContext(callId: string): Promise<CallContext | null>;
// Your code: shows the call's context in the panel, or clears it for null.
declare function showCallContext(context: CallContext | null): void;

let latestLookup = 0;
let latestAnswer = 0;

// Answers Dialpad, and never rejects. Dialpad keeps its previous answer when it
// refuses one, so this sends a refused answer once more, unless a newer answer
// went out meanwhile.
async function answer(callId: string, shown: boolean): Promise<void> {
  const sent = ++latestAnswer;
  try {
    await setCallContextShown(rightbar, callId, shown);
    return;
  } catch (error) {
    console.warn("Dialpad didn't take the call context answer", error);
  }
  if (sent !== latestAnswer) return;
  await setCallContextShown(rightbar, callId, shown).catch((error: unknown) => {
    console.warn("Dialpad didn't take the call context answer again", error);
  });
}

// Shows the call's context and answers Dialpad.
async function answerForCall(callId: string | null): Promise<void> {
  const lookup = ++latestLookup;
  // Clear the earlier context, so it never shows for another call or after a
  // hangup, even if this lookup fails.
  showCallContext(null);
  if (!callId) return;
  // The panel shows nothing until the lookup ends, so let More Info show.
  // Not awaited, so the lookup starts at once.
  answer(callId, false);
  let context: CallContext | null = null;
  try {
    context = await fetchCallContext(callId);
  } catch (error) {
    // The panel keeps showing nothing, and More Info keeps the context.
    console.warn("The call's context didn't load", error);
  }
  // Drop this lookup once a later call or hand-over started its own.
  if (lookup !== latestLookup) return;
  showCallContext(context);
  if (context) await answer(callId, true);
}

rightbar.watch(
  (state) => (state.call?.state === "hangup" ? null : (state.call?.id ?? null)),
  (callId) => {
    answerForCall(callId).catch((error: unknown) => {
      console.warn("The panel couldn't answer for the call's context", error);
    });
  },
);
```

`watch()` calls back at once and again for each call, so the panel answers on
every start and for every call. If your panel gets new context for the same
call, for example after a second hand-over, call `answerForCall()` again.

Each lookup clears the panel and answers `false` first, so More Info shows the
context while the panel is blank, even if the lookup is slow or fails. Once the
lookup finds context, the panel shows it and answers `true`. Dialpad keeps only
the latest answer, so the code drops a lookup that a later one replaced, both
its context and its answer. Otherwise a slow lookup for an earlier call or
hand-over could finish last, show the wrong context, and overwrite the right
answer. When Dialpad refuses an answer, the code sends it once more, but not
over a newer answer.

---

**Previous:** [13. Build the panel in React](13-react.md) ·
**Next:** [Reference](reference.md) ·
[Contents](../README.md#the-guide)
