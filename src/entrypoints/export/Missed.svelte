<script lang="ts">
  // Files that couldn't be saved: the name, why, and the Canvas page they were
  // on, so people can go and look at it there.
  import type { FoundIn } from '../../engine/types';

  let { items }: { items: { name: string; why: string; foundIn?: FoundIn }[] } = $props();
</script>

<ul>
  {#each items as item, i (i)}
    <li>
      <span class="name">{item.name}</span>
      <span class="small">{item.why}</span>
      {#if item.foundIn}
        <a class="small" href={item.foundIn.url} target="_blank" rel="noreferrer"
          >{item.foundIn.label}</a
        >
      {/if}
    </li>
  {/each}
</ul>

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 10px 14px;
    border-radius: 14px;
    background: var(--sun-wash);
    display: grid;
    gap: 10px;
    font-size: 14px;
  }
  li {
    display: grid;
    gap: 2px;
    justify-items: start;
  }
  .name,
  a {
    overflow-wrap: anywhere;
  }
</style>
