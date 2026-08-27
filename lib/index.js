import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const inject = ['webServer', 'credentials']
const BALANCE_URL = 'https://api.deepseek.com/user/balance'
const STATE_FILE = path.join(os.homedir(), '.dsh', '.ds-balance-state.json')

const WIDGET_JS = [
  '(function(){',
  'if(window.__dsBalanceWidget)return;window.__dsBalanceWidget=true;',
  'var el=document.createElement("div");',
  'el.style.cssText="position:fixed;right:12px;bottom:12px;z-index:9998;background:rgba(15,23,42,0.55);border:1px solid rgba(56,189,248,0.25);border-radius:10px;padding:8px 12px;min-width:170px;font-family:system-ui,sans-serif;box-shadow:0 2px 12px rgba(0,0,0,0.2);pointer-events:none;";',
  'el.innerHTML="<div style=\\"font-weight:600;color:#7dd3fc;font-size:11px;margin-bottom:2px\\">DeepSeek 余额</div><div class=\\"b\\" style=\\"font-size:18px;font-weight:800;color:#fff\\">…</div><div class=\\"u\\" style=\\"font-size:11px;color:#fca5a5;margin-top:3px\\"></div><div class=\\"d\\" style=\\"font-size:10px;color:rgba(226,232,240,0.75);margin-top:2px\\"></div><div class=\\"s\\" style=\\"font-size:9px;color:rgba(226,232,240,0.6);margin-top:2px\\"></div>";',
  'var btn=document.createElement("div");',
  'btn.textContent="\\u21bb";',
  'btn.title="刷新";',
  'btn.style.cssText="position:absolute;right:6px;top:6px;pointer-events:auto;cursor:pointer;color:#7dd3fc;font-size:15px;font-weight:700;line-height:1;padding:2px 5px;user-select:none;";',
  'el.appendChild(btn);',
  'document.body.appendChild(el);',
  'var b=el.querySelector(".b"),u=el.querySelector(".u"),d=el.querySelector(".d"),s=el.querySelector(".s");',
  'function f(x){var n=Number(x);return isFinite(n)?n.toFixed(2):"--";}',
  'function apply(p){if(p&&p.ok){b.textContent=(p.currency||"CNY")+" "+f(p.totalBalance);u.textContent="今日已用 \\u00a5"+f(p.todayUsed);d.textContent="充值 "+f(p.toppedUp)+" \\u00b7 赠送 "+f(p.granted);s.textContent="更新于 "+(p.updatedAt?new Date(p.updatedAt).toLocaleTimeString():"--");}else{b.textContent="--";u.textContent=(p&&p.error)?p.error:"获取失败";}}',
  'function rf(force){fetch("/ds-balance/balance.json"+(force?"?force=1":""),{cache:"no-store"}).then(function(r){return r.json()}).then(apply).catch(function(){b.textContent="--";u.textContent="获取失败";});}',
  'btn.onclick=function(){rf(true);};',
  'rf(false);setInterval(function(){rf(false);},30000);',
  '})();'
].join('\n')

function apply(ctx) {
  let cache = null
  let inflight = null
  const disposers = []

  function loadState() {
    try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) } catch (e) { return {} }
  }
  function saveState(s) {
    try { fs.writeFileSync(STATE_FILE, JSON.stringify(s), 'utf8') } catch (e) {}
  }

  async function fetchBalance() {
    let cred
    try { cred = await ctx.credentials.resolve('DEEPSEEK_API_KEY') } catch (e) { return { ok: false, error: '凭据读取失败' } }
    if (!cred) return { ok: false, error: '未配置 DEEPSEEK_API_KEY' }
    try {
      const res = await fetch(BALANCE_URL, { headers: { Authorization: 'Bearer ' + cred.value }, signal: AbortSignal.timeout(20000) })
      if (!res.ok) return { ok: false, error: 'HTTP ' + res.status }
      const data = await res.json()
      const info = (data.balance_infos && data.balance_infos[0]) || {}
      const total = Number(info.total_balance)
      const today = new Date().toISOString().slice(0, 10)
      const st = loadState()
      const start = (st.date === today && st.startBalance != null) ? Number(st.startBalance) : total
      saveState({ date: today, startBalance: start })
      const todayUsed = Math.round((start - total) * 100) / 100
      return { ok: true, totalBalance: total, currency: String(info.currency || 'CNY'), granted: info.granted_balance, toppedUp: info.topped_up_balance, todayUsed: todayUsed, updatedAt: new Date().toISOString() }
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) }
    }
  }

  const TTL_MS = 60000
  let cacheAt = 0
  function getBalance(force) {
    if (!force && cache && Date.now() - cacheAt < TTL_MS) return Promise.resolve(cache)
    if (inflight) return inflight
    inflight = fetchBalance().then((r) => { cache = r; cacheAt = Date.now(); inflight = null; return r })
    return inflight
  }

  disposers.push(ctx.webServer.register({
    kind: 'exact',
    path: '/ds-balance/balance.json',
    handler: async (req, res) => {
      const force = (req.url || '').indexOf('force=1') !== -1
      const payload = await getBalance(force)
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(payload))
    }
  }))

  disposers.push(ctx.webServer.register({
    kind: 'exact',
    path: '/ds-balance/widget.js',
    handler: (req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(WIDGET_JS)
    }
  }))

  disposers.push(ctx.webServer.tapIndex((html) => {
    if (html.indexOf('/ds-balance/widget.js') !== -1) return html
    const tag = '<script defer src="/ds-balance/widget.js"></script>'
    if (html.indexOf('</body>') !== -1) return html.replace('</body>', tag + '</body>')
    return html + tag
  }))

  ctx.effect(() => () => { for (const d of disposers) { try { d() } catch (e) {} } })
}

export { inject, apply }
