<script lang="ts">
  import { onMount } from 'svelte';
  import { browser } from 'wxt/browser';
  import { feedbackUrl } from '../../app/links';
  import Icon from '../../ui/Icon.svelte';
  import Setting from './Setting.svelte';
  import { options, save } from './state.svelte';
  import SwitchRow from './SwitchRow.svelte';

  const CDN = { origins: ['*://*.canvas-user-content.com/*'] };

  const settings = $derived(options.settings);
  let maxSizeText = $state(
    options.settings.maxFileSizeMB ? String(options.settings.maxFileSizeMB) : '',
  );
  let cdnGranted = $state<boolean | null>(null);
  const betaFeedback = feedbackUrl(
    browser.runtime.getManifest().version,
    import.meta.env.BROWSER,
    'About recordings, reading lists or transcripts: ',
  );

  onMount(async () => {
    cdnGranted = await browser.permissions.contains(CDN);
  });

  const maxSizeError = $derived(
    maxSizeText.trim() !== '' && !/^\d+$/.test(maxSizeText.trim())
      ? 'Enter a whole number of megabytes, or leave it empty.'
      : '',
  );

  function commitMaxSize() {
    if (maxSizeError) return;
    void save({ maxFileSizeMB: Number(maxSizeText.trim() || 0) });
  }

  async function allowCdn() {
    // Must be the first thing in the click handler, or Firefox refuses the prompt.
    cdnGranted = await browser.permissions.request(CDN);
  }
</script>

<Setting
  id="s-format"
  title="Pages and assignments"
  text="How pages, assignments and discussions are saved in a copy to keep."
>
  {#if settings.profile === 'copy'}
    <div class="opts wide" role="radiogroup" aria-labelledby="s-format">
      <div class="opt">
        <label>
          <input
            type="radio"
            class="radio"
            name="format"
            checked={settings.exportFormat !== 'markdown'}
            onchange={() => save({ exportFormat: 'html' })}
          />
          <span><strong>Web pages</strong><span class="small">Open in any browser</span></span>
        </label>
      </div>
      <div class="opt">
        <label>
          <input
            type="radio"
            class="radio"
            name="format"
            checked={settings.exportFormat === 'markdown'}
            onchange={() => save({ exportFormat: 'markdown' })}
          />
          <span
            ><strong>Markdown</strong><span class="small">For notes apps and AI tools</span></span
          >
        </label>
      </div>
    </div>
  {:else}
    <p class="note">Study packs and files for code are always Markdown.</p>
  {/if}
</Setting>

<Setting id="s-videos" title="Videos" text="Videos are often the biggest part of a course.">
  <div class="wide">
    <SwitchRow
      title="Skip videos"
      text="Video files are left out of every download."
      checked={settings.excludeVideos}
      onchange={(on: boolean) => save({ excludeVideos: on })}
    />
  </div>
</Setting>

<Setting
  id="s-beta"
  title="Beta"
  text="New, and off until you turn it on. Every school sets these up differently, so they may not work at yours yet."
>
  <div class="wide">
    <SwitchRow
      title="Recordings and reading lists"
      text="Saves lecture videos from Panopto, Kaltura, YuJa, Echo360 and Canvas Studio, what's said in Zoom and Vimeo ones, and reading lists from Talis, Leganto and Keylinks."
      checked={settings.otherTools}
      onchange={(on: boolean) => save({ otherTools: on })}
    />
    <SwitchRow
      title="Write down what's said"
      text="Videos without captions get a transcript, made on your own computer. An hour of video takes about a minute."
      checked={settings.transcripts}
      onchange={(on: boolean) => save({ transcripts: on })}
    />
    <p class="ask">
      Tried one? Whether it worked or not, it helps to know.
      <a href={betaFeedback} target="_blank" rel="noopener">Tell me how it went</a>
    </p>
  </div>
</Setting>

<Setting
  id="s-size"
  title="Size limit"
  text="Bigger files are skipped. Leave it empty for no limit."
>
  <label class="field">
    <span class="label">Files larger than (MB)</span>
    <input
      class="input num"
      type="text"
      inputmode="numeric"
      bind:value={maxSizeText}
      onchange={commitMaxSize}
      aria-invalid={maxSizeError !== ''}
      aria-describedby="max-size-error"
    />
    <span id="max-size-error" class="error">{maxSizeError}</span>
  </label>
</Setting>

<Setting
  id="s-cdn"
  title="Submitted files"
  text="Some schools serve submitted files and discussion attachments from canvas-user-content.com. If those files fail, allow access."
>
  {#if cdnGranted}
    <span class="chip chip-mint"><Icon name="check" />Access allowed</span>
  {:else if cdnGranted === false}
    <button type="button" class="btn btn-light btn-sm" onclick={allowCdn}>Allow access</button>
  {/if}
</Setting>

<style>
  .ask {
    margin: 4px 0 0;
    font-size: 14px;
    color: var(--ink-3);
  }
  .ask a {
    font-weight: 600;
    color: var(--ink);
    text-underline-offset: 3px;
  }
  .note {
    margin: 0;
    font-size: 15px;
    color: var(--ink-2);
  }
  .field {
    display: grid;
    gap: 6px;
    width: 100%;
    max-width: 240px;
  }
  .error {
    font-size: 14px;
    color: var(--red-ink);
  }
  .error:empty {
    display: none;
  }
</style>
