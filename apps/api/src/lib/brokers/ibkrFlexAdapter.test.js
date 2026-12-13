import { describe, it, expect } from 'vitest';
import { parseIbkrFlexXml, parseIbkrDateTime } from './ibkrFlexAdapter.js';

const SAMPLE_FLEX_XML = `<?xml version="1.0" encoding="UTF-8"?>
<FlexQueryResponse queryName="MavRixActivity" type="AF">
  <FlexStatements count="2">
    <FlexStatement accountId="U1234567" fromDate="20260301" toDate="20260315">
      <AccountInformation accountId="U1234567" acctAlias="Main Margin" currency="USD" />
      <EquitySummaryInBase>
        <EquitySummaryByReportDateInBase accountId="U1234567" reportDate="20260315" total="125400.50" />
      </EquitySummaryInBase>
      <Trades>
        <Trade accountId="U1234567" symbol="AAPL" buySell="BUY" quantity="100" tradePrice="185.50" ibCommission="-1.05" fifoPnlRealized="0" dateTime="20260310;093510" ibExecID="EX-1001" openCloseIndicator="O" multiplier="1" />
        <Trade accountId="U1234567" symbol="AAPL" buySell="SELL" quantity="-100" tradePrice="189.00" ibCommission="-1.05" fifoPnlRealized="350.00" dateTime="20260310;111500" ibExecID="EX-1002" openCloseIndicator="C" multiplier="1" />
      </Trades>
    </FlexStatement>
    <FlexStatement accountId="DU998877" fromDate="20260301" toDate="20260315">
      <AccountInformation accountId="DU998877" acctAlias="Paper Sim" currency="EUR" />
      <Trades>
        <TradeConfirm accountId="DU998877" underlyingSymbol="MES" symbol="MESM6" buySell="BUY" quantity="2" price="5300.25" commission="1.24" dateTime="20260312;140000" execID="SIM-55" multiplier="5" />
      </Trades>
    </FlexStatement>
  </FlexStatements>
</FlexQueryResponse>`;

describe('ibkrFlexAdapter XML parser', () => {
  it('parses IBKR compact date/time formats safely', () => {
    expect(parseIbkrDateTime('20260310;093510')).toBe('2026-03-10T09:35:10.000Z');
    expect(parseIbkrDateTime('20260310;09:35:10')).toBe('2026-03-10T09:35:10.000Z');
    expect(parseIbkrDateTime('20260310')).toBe('2026-03-10T00:00:00.000Z');
    expect(parseIbkrDateTime('')).toBeNull();
  });

  it('discovers Live & Paper DU accounts, aliases, equity balances, and normalized fills', () => {
    const parsed = parseIbkrFlexXml(SAMPLE_FLEX_XML);

    expect(parsed.accounts).toHaveLength(2);
    expect(parsed.accounts[0]).toEqual({
      externalAccountId: 'U1234567',
      externalAccountName: 'Main Margin',
      accountType: 'Live',
      balance: 125400.5,
      currency: 'USD',
    });
    expect(parsed.accounts[1]).toEqual({
      externalAccountId: 'DU998877',
      externalAccountName: 'Paper Sim',
      accountType: 'Demo',
      balance: 0,
      currency: 'EUR',
    });

    const liveExecs = parsed.executionsByAccount.get('U1234567');
    expect(liveExecs).toHaveLength(2);
    expect(liveExecs[0]).toMatchObject({
      externalFillId: 'ibkr_EX-1001',
      symbol: 'AAPL',
      side: 'BUY',
      quantity: 100,
      price: 185.5,
      commission: 1.05,
      timestamp: '2026-03-10T09:35:10.000Z',
    });
    expect(liveExecs[1]).toMatchObject({
      externalFillId: 'ibkr_EX-1002',
      side: 'SELL',
      quantity: 100,
      realizedPnl: 350,
    });

    const paperExecs = parsed.executionsByAccount.get('DU998877');
    expect(paperExecs).toHaveLength(1);
    expect(paperExecs[0]).toMatchObject({
      externalFillId: 'ibkr_SIM-55',
      symbol: 'MES',
      multiplier: 5,
      quantity: 2,
    });
  });
});
