<script setup lang="ts">
// The "Hide More info" / "Show More info" button, shown in the call card while a call is ringing or
// connected. It tries `setCallContextShown()` from the SDK's restricted entry point
// (`@dialpad/dialapp-external-sdk/restricted`), which tells Dialpad whether the panel shows the
// call's context. For an app Dialpad has flagged `rightbar_replaces_call_context`, Dialpad then
// leaves out the More Info section of its right sidebar for that call; for any other app it accepts
// the answer and changes nothing. Chapter 14 of the guide explains both.
//
// The button is a stand-in, so the demo can show the round trip. A real app doesn't ask the user: it
// answers `true` once its panel shows the call's context, and `false` when it has none for the call.
// The panel can't see the app's flags, so the label says what the panel last asked for, not what
// Dialpad shows.
import { setCallContextShown } from '@dialpad/dialapp-external-sdk/restricted';
import { useRightbar } from '@dialpad/dialapp-external-sdk/vue';
import { DtButton } from '@dialpad/dialtone/vue/lib/button';
import { computed, ref } from 'vue';

const { state, rightbar, showToast } = useRightbar();

/** The id of the call More Info is about: one that is ringing or connected, or null. */
const ongoingCallId = computed(() => {
  const call = state.value.call;
  return call?.id && call.state !== 'hangup' ? call.id : null;
});

/**
 * The call the panel last told Dialpad it shows the context of, or null. Dialpad keys the answer
 * by call and forgets it when the panel reloads, so a new call, and a reloaded panel, start with
 * More Info shown, as this does.
 */
const shownFor = ref<string | null>(null);

/** Whether the panel last told Dialpad it shows the ongoing call's context. */
const shown = computed(
  () => ongoingCallId.value !== null && shownFor.value === ongoingCallId.value,
);

/** True while Dialpad hasn't answered the last click yet. */
const sending = ref(false);

/** Tell Dialpad the opposite of the last answer for the ongoing call. */
async function toggle(): Promise<void> {
  const callId = ongoingCallId.value;
  if (!callId) {
    return;
  }
  const next = !shown.value;
  sending.value = true;
  try {
    await setCallContextShown(rightbar, callId, next);
    shownFor.value = next ? callId : null;
  } catch (error) {
    // A Dialpad without this message answers `PATH_NOT_FOUND`; the label stays as it was.
    console.warn("Dialpad didn't take the call context answer", error);
    showToast({
      text: "Dialpad couldn't change More Info",
      type: 'error',
    }).catch((toastError: unknown) => {
      console.warn("Dialpad didn't show the toast", toastError);
    });
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <DtButton
    v-if="ongoingCallId"
    class="acme-more-info"
    importance="clear"
    size="xs"
    :loading="sending"
    data-testid="more-info-toggle"
    @click="toggle"
  >
    {{ shown ? 'Show More info' : 'Hide More info' }}
  </DtButton>
</template>

<style>
.acme-more-info {
  margin-top: var(--dt-space-300);
}
</style>
