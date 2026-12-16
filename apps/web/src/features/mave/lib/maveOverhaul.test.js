import { describe, expect, it } from 'vitest';

import {
  MAVE_COMMAND_CATALOG,
  matchLocalMaveIntent,
  resolveDestination,
} from './maveCommandRouter';
import {
  extractWakeCommand,
  getVoiceCapabilities,
  isDismissPhrase,
  parseVoiceConfirmation,
  prepareSpeechText,
} from './voiceEngine';
import {
  executePageAction,
  markMaveNavigation,
  registerMavePageController,
} from './mavePageBridge';
import {
  normalizeAlertCondition,
  resolveTagInputs,
  resolveTradeTarget,
} from './maveTools';

describe('Mave Deterministic Navigation & Command Router', () => {
  it('resolves exact routes, page names, spoken aliases, and symbol hints', () => {
    const cal = resolveDestination('economic calendar');
    expect(cal.ok).toBe(true);
    expect(cal.kind).toBe('route');
    expect(cal.path).toBe('/utilities/calendar');

    const gexEs = resolveDestination('ES gex page please');
    expect(gexEs.ok).toBe(true);
    expect(gexEs.kind).toBe('route');
    expect(gexEs.path).toBe('/utilities/gex');
    expect(gexEs.pageAction).toEqual({ action: 'set_symbol', params: { symbol: 'ES' } });

    const quantLab = resolveDestination('quant lab');
    expect(quantLab.ok).toBe(true);
    expect(quantLab.path).toBe('/journal/analyse');
    expect(quantLab.pageAction).toEqual({ action: 'set_tab', params: { tab: 'quant' } });

    const reportCard = resolveDestination('report card');
    expect(reportCard.ok).toBe(true);
    expect(reportCard.fullPath).toBe('/journal/logs?share=1');

    const playbooks = resolveDestination('playbooks');
    expect(playbooks.ok).toBe(true);
    expect(playbooks.path).toBe('/manage/strategies');
  });

  it('resolves workspace modals and settings sub-tabs', () => {
    const sizer = resolveDestination('quick sizer');
    expect(sizer).toMatchObject({ ok: true, kind: 'modal', tool: 'quick_sizer' });

    const appearance = resolveDestination('settings appearance');
    expect(appearance).toMatchObject({
      ok: true,
      kind: 'modal',
      tool: 'settings',
      params: { settingsTab: 'appearance' },
    });
  });

  it('matches instant local intents and defers compound prompts to the LLM', () => {
    const openCal = matchLocalMaveIntent('open economic calendar');
    expect(openCal).toMatchObject({ kind: 'navigate', dest: { path: '/utilities/calendar' } });

    const openChartNq = matchLocalMaveIntent('pull up NQ chart');
    expect(openChartNq).toMatchObject({
      kind: 'navigate',
      dest: {
        path: '/utilities/chart',
        pageAction: { action: 'set_symbol', params: { symbol: 'NQ' } },
      },
    });

    const mute = matchLocalMaveIntent('mute voice');
    expect(mute).toMatchObject({ kind: 'voice_control', operation: 'set_auto_speak', value: false });

    const acc = matchLocalMaveIntent('switch account to Funded Live', {
      accounts: [{ id: 'acc-1', name: 'Funded Live', type: 'Live' }],
    });
    expect(acc).toMatchObject({
      kind: 'tool',
      toolName: 'select_account',
      args: { accountIdOrName: 'acc-1' },
    });

    const briefing = matchLocalMaveIntent('run pre-market briefing');
    expect(briefing).toMatchObject({ kind: 'workflow', workflowId: 'pre_market_briefing' });

    // Compound instructions must bypass local router so the LLM executes every step
    expect(matchLocalMaveIntent('open chart and set timeframe to 5m')).toBeNull();
    expect(matchLocalMaveIntent('what is my win rate this week?')).toBeNull();
    expect(MAVE_COMMAND_CATALOG.length).toBeGreaterThan(10);
  });
});

describe('Mave Voice Engine & Wake Word Matching', () => {
  it('matches default, phonetic aliases, and custom wake phrases', () => {
    expect(extractWakeCommand('Hey Mave, open economic calendar')).toEqual({
      matched: true,
      command: 'open economic calendar',
    });
    expect(extractWakeCommand('Hey Maeve open gex')).toEqual({
      matched: true,
      command: 'open gex',
    });
    expect(extractWakeCommand('Hey Jarvis review my last trade', 'hey jarvis')).toEqual({
      matched: true,
      command: 'review my last trade',
    });
    expect(extractWakeCommand('random trading note')).toEqual({
      matched: false,
      command: '',
    });
  });

  it('parses confirmations, dismiss phrases, speech cleanup, and capability probe', () => {
    expect(parseVoiceConfirmation('yes go ahead')).toBe(true);
    expect(parseVoiceConfirmation("don't do it cancel")).toBe(false);
    expect(parseVoiceConfirmation('maybe later')).toBeNull();

    expect(isDismissPhrase('stand down')).toBe(true);
    expect(isDismissPhrase('open chart')).toBe(false);

    expect(prepareSpeechText('**Win rate** is 62.5% ($1,250)')).toBe(
      'Win rate is 62.5 percent (1,250 dollars)'
    );

    const caps = getVoiceCapabilities();
    expect(typeof caps.speechRecognitionSupported).toBe('boolean');
    expect(typeof caps.speechSynthesisSupported).toBe('boolean');
  });
});

describe('Mave Page Bridge & Tool Resolvers', () => {
  it('matches both snake_case and camelCase page controller actions and waits on nav mount', async () => {
    markMaveNavigation();
    let seen = null;
    const promise = executePageAction('setSymbol', { symbol: 'ES' }, 'test-gex', { waitMs: 500 });

    const unregister = registerMavePageController('test-gex', () => ({
      label: 'Test GEX',
      actions: {
        set_symbol: ({ symbol }) => {
          seen = symbol;
          return { ok: true, summary: `Set ${symbol}` };
        },
      },
    }));

    const res = await promise;
    unregister();
    expect(res.ok).toBe(true);
    expect(seen).toBe('ES');
  });

  it('resolves natural trade queries, custom/behavior tags, and alert conditions', () => {
    const trades = [
      { id: 't1', date: '2026-12-10', entryTime: '09:30', symbol: 'NQ', pnl: 450, notes: 'Opening drive' },
      { id: 't2', date: '2026-12-12', entryTime: '10:15', symbol: 'NQ', pnl: -180, notes: 'Revenge entry' },
      { id: 't3', date: '2026-12-14', entryTime: '14:00', symbol: 'ES', pnl: 320, notes: 'VWAP bounce' },
    ];

    expect(resolveTradeTarget(trades, 'last')?.id).toBe('t3');
    expect(resolveTradeTarget(trades, 'last NQ loss')?.id).toBe('t2');
    expect(resolveTradeTarget(trades, 'latest NQ win')?.id).toBe('t1');

    const tags = resolveTagInputs(
      { tagIds: ['A+ Setup', 'fomo'], behaviorTags: ['FOMO'] },
      [{ id: 'tag-1', name: 'A+ Setup' }]
    );
    expect(tags.customTagIds).toContain('tag-1');
    expect(tags.behaviorTags.length).toBeGreaterThanOrEqual(1);

    expect(normalizeAlertCondition('above')).toBe('price_above');
    expect(normalizeAlertCondition('lt')).toBe('price_below');
    expect(normalizeAlertCondition('gex')).toBe('gex_touch');
    expect(normalizeAlertCondition('vwap_cross_above')).toBe('vwap_cross_above');
  });
});
