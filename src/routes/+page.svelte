<script lang="ts">
	import { app } from '#lib/state.svelte';
	import Dashboard from '#lib/components/Dashboard.svelte';
	import HmiInfo from '#lib/components/HmiInfo.svelte';
	import MotorInfo from '#lib/components/MotorInfo.svelte';
	import DriveParams from '#lib/components/DriveParams.svelte';
	import SpeedUnlock from '#lib/components/SpeedUnlock.svelte';
	import LogView from '#lib/components/LogView.svelte';
</script>

{#if app.currentTab === 'dashboard'}
	<Dashboard />
{:else if app.currentTab === 'hmi'}
	<HmiInfo />
{:else if app.currentTab === 'motor'}
	<MotorInfo />
{:else if app.currentTab === 'drive'}
	<DriveParams />
{:else if app.currentTab === 'unlock'}
	<SpeedUnlock />
{:else if app.currentTab === 'log'}
	<LogView />
{/if}
