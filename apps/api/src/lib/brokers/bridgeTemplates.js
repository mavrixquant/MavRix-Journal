// ============================================================================
// Ready-to-Use Webhook Bridge Script Templates (MT4, MT5, NinjaTrader 8, Webhooks)
// Zero-fee push automation for FTMO, FundingPips, Apex, TradeLocker, DXtrade.
// ============================================================================

export function buildBridgeTemplates({ webhookUrl = 'https://your-server/api/brokers/webhook', token = 'YOUR_BRIDGE_BEARER_TOKEN' } = {}) {
  return [
    {
      id: 'mt5',
      title: 'MetaTrader 5 Expert Advisor (.mq5)',
      filename: 'MavRixBridge_MT5.mq5',
      language: 'mql5',
      instructions: [
        'In MT5 go to Tools -> Options -> Expert Advisors and allow WebRequest for your MavRix server URL.',
        'Save this file under MQL5/Experts/MavRixBridge_MT5.mq5, compile in MetaEditor, and attach to any chart.',
      ],
      code: `//+------------------------------------------------------------------+
//| MavRix Journal Live Bridge EA for MetaTrader 5                   |
//+------------------------------------------------------------------+
#property strict
input string InpWebhookUrl = "${webhookUrl}";
input string InpBearerToken = "${token}";

ulong lastSentDeal = 0;

void OnInit() { EventSetTimer(15); }
void OnDeinit(const int reason) { EventKillTimer(); }

void OnTimer() {
   datetime toTime = TimeCurrent();
   datetime fromTime = toTime - 86400;
   if (!HistorySelect(fromTime, toTime)) return;

   int total = HistoryDealsTotal();
   for (int i = 0; i < total; i++) {
      ulong ticket = HistoryDealsGetTicket(i);
      if (ticket <= lastSentDeal) continue;
      if (HistoryDealGetInteger(ticket, DEAL_ENTRY) != DEAL_ENTRY_OUT) continue;

      string symbol = HistoryDealGetString(ticket, DEAL_SYMBOL);
      long dealType = HistoryDealGetInteger(ticket, DEAL_TYPE);
      string dir = (dealType == DEAL_TYPE_SELL) ? "Long" : "Short";
      double price = HistoryDealGetDouble(ticket, DEAL_PRICE);
      double vol = HistoryDealGetDouble(ticket, DEAL_VOLUME);
      double profit = HistoryDealGetDouble(ticket, DEAL_PROFIT);
      double comm = MathAbs(HistoryDealGetDouble(ticket, DEAL_COMMISSION));
      string closedAt = TimeToString((datetime)HistoryDealGetInteger(ticket, DEAL_TIME), TIME_DATE|TIME_SECONDS);
      StringReplace(closedAt, ".", "-");

      string json = StringFormat(
         "{\\"trade\\":{\\"externalTradeId\\":\\"mt5_%I64u\\",\\"symbol\\":\\"%s\\",\\"direction\\":\\"%s\\",\\"closedAt\\":\\"%sZ\\",\\"exitPrice\\":%.5f,\\"quantity\\":%.4f,\\"pnl\\":%.2f,\\"commission\\":%.2f}}",
         ticket, symbol, dir, closedAt, price, vol, profit, comm
      );

      char post[]; char result[]; string headers;
      StringToCharArray(json, post, 0, StringLen(json));
      string reqHeaders = "Content-Type: application/json\\r\\nAuthorization: Bearer " + InpBearerToken + "\\r\\n";
      int res = WebRequest("POST", InpWebhookUrl, reqHeaders, 5000, post, result, headers);
      if (res >= 200 && res < 300) lastSentDeal = ticket;
   }
}`,
    },
    {
      id: 'mt4',
      title: 'MetaTrader 4 Expert Advisor (.mq4)',
      filename: 'MavRixBridge_MT4.mq4',
      language: 'mql4',
      instructions: [
        'In MT4 go to Tools -> Options -> Expert Advisors and add your MavRix server URL to Allow WebRequest.',
        'Save in MQL4/Experts/MavRixBridge_MT4.mq4, compile, and attach to a chart.',
      ],
      code: `//+------------------------------------------------------------------+
//| MavRix Journal Live Bridge EA for MetaTrader 4                   |
//+------------------------------------------------------------------+
#property strict
extern string InpWebhookUrl = "${webhookUrl}";
extern string InpBearerToken = "${token}";

int lastTicket = 0;

int OnInit() { EventSetTimer(15); return(INIT_SUCCEEDED); }
void OnDeinit(const int reason) { EventKillTimer(); }

void OnTimer() {
   int total = OrdersHistoryTotal();
   for (int i = MathMax(0, total - 30); i < total; i++) {
      if (!OrderSelect(i, SELECT_BY_POS, MODE_HISTORY)) continue;
      if (OrderType() > OP_SELL) continue;
      if (OrderTicket() <= lastTicket) continue;

      string dir = (OrderType() == OP_BUY) ? "Long" : "Short";
      double pnl = OrderProfit() + OrderSwap();
      double comm = MathAbs(OrderCommission());
      string closedAt = TimeToStr(OrderCloseTime(), TIME_DATE|TIME_SECONDS);
      StringReplace(closedAt, ".", "-");

      string json = StringFormat(
         "{\\"trade\\":{\\"externalTradeId\\":\\"mt4_%d\\",\\"symbol\\":\\"%s\\",\\"direction\\":\\"%s\\",\\"closedAt\\":\\"%sZ\\",\\"entryPrice\\":%.5f,\\"exitPrice\\":%.5f,\\"quantity\\":%.2f,\\"pnl\\":%.2f,\\"commission\\":%.2f}}",
         OrderTicket(), OrderSymbol(), dir, closedAt, OrderOpenPrice(), OrderClosePrice(), OrderLots(), pnl, comm
      );

      char post[]; char result[]; string headers;
      StringToCharArray(json, post, 0, StringLen(json));
      string reqHeaders = "Content-Type: application/json\\r\\nAuthorization: Bearer " + InpBearerToken + "\\r\\n";
      int res = WebRequest("POST", InpWebhookUrl, reqHeaders, 5000, post, result, headers);
      if (res >= 200 && res < 300) lastTicket = OrderTicket();
   }
}`,
    },
    {
      id: 'nt8',
      title: 'NinjaTrader 8 AddOn / Strategy Bridge (.cs)',
      filename: 'MavRixBridgeNT8.cs',
      language: 'csharp',
      instructions: [
        'Place inside Documents/NinjaTrader 8/bin/Custom/Strategies/ and compile inside NinjaScript Editor.',
        'Attach to a live or prop account (Apex / Bulenox / MFFU / Rithmic) to push executions directly on close.',
      ],
      code: `using System;
using System.Net.Http;
using System.Text;
using NinjaTrader.Cbi;
using NinjaTrader.NinjaScript.Strategies;

namespace NinjaTrader.NinjaScript.Strategies {
    public class MavRixBridgeNT8 : Strategy {
        private static readonly HttpClient _http = new HttpClient();
        [NinjaScriptProperty] public string WebhookUrl { get; set; } = "${webhookUrl}";
        [NinjaScriptProperty] public string BearerToken { get; set; } = "${token}";

        protected override void OnExecutionUpdate(Execution execution, string executionId, double price, int quantity, MarketPosition marketPosition, string orderId, DateTime time) {
            if (execution == null || execution.Order == null || execution.Order.OrderState != OrderState.Filled) return;
            if (marketPosition != MarketPosition.Flat) return;

            var dir = execution.Order.IsShort ? "Long" : "Short";
            var payload = string.Format(
                System.Globalization.CultureInfo.InvariantCulture,
                "{{\\"trade\\":{{\\"externalTradeId\\":\\"nt8_{0}\\",\\"symbol\\":\\"{1}\\",\\"direction\\":\\"{2}\\",\\"closedAt\\":\\"{3:O}\\",\\"exitPrice\\":{4},\\"quantity\\":{5},\\"pnl\\":0,\\"commission\\":{6}}}}}",
                executionId, execution.Instrument.MasterInstrument.Name, dir, time.ToUniversalTime(), price, quantity, execution.Commission
            );

            var req = new HttpRequestMessage(HttpMethod.Post, WebhookUrl);
            req.Headers.TryAddWithoutValidation("Authorization", "Bearer " + BearerToken);
            req.Content = new StringContent(payload, Encoding.UTF8, "application/json");
            _ = _http.SendAsync(req);
        }
    }
}`,
    },
    {
      id: 'universal',
      title: 'TradeLocker / DXtrade / Match-Trader / Webhook JSON Spec',
      filename: 'mavrix_webhook_payload.json',
      language: 'json',
      instructions: [
        'Use any TradeLocker/DXtrade automation script, TradingView webhook relay, or Zapier/Make flow to POST closed trades.',
        'Include Authorization: Bearer <token> header and idempotent externalTradeId.',
      ],
      code: `POST ${webhookUrl}
Authorization: Bearer ${token}
Content-Type: application/json

{
  "trade": {
    "externalTradeId": "tl_order_948120",
    "symbol": "XAUUSD",
    "direction": "Long",
    "openedAt": "2026-12-16T13:30:00Z",
    "closedAt": "2026-12-16T14:12:00Z",
    "entryPrice": 2652.40,
    "exitPrice": 2664.10,
    "stopLoss": 2647.00,
    "takeProfit": 2665.00,
    "quantity": 1.0,
    "pnl": 1170.00,
    "commission": 7.00,
    "notes": "TradeLocker London continuation"
  }
}`,
    },
  ];
}
