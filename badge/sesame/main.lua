-- Sesame for the Solana Breakpoint badge: live games, real odds, practice money by default.
--
-- Games and prices come from mysesame.app (/api/badge/board and /api/badge/bets). Practice money
-- is kept on this badge. Challenges between badges are calls between friends, with no stakes.
--
-- Real money only through a Sesame agent paired from the owner's phone (Agent tab): the badge asks
-- (/api/badge/bet, with a PIN), Sesame's server places the bet with the agent's key, and the agent's
-- allowance on Solana (Sesame Limits, or a Swig wallet for agents set up before 8 December 2026)
-- refuses anything over its daily budget. The badge holds no key and signs nothing. Every launch
-- starts on practice money.
--
-- Look: black, one sans at 14, 20 and 32, 16 px margins, one accent (light blue) for what you
-- picked. 12 (always mono) only in the mode band at the top, like the key hint at the bottom.
-- One job per screen: a game is two steps, pick a side, then the stake.

local API = "https://mysesame.app/api/badge/"
local START = 10000                                   -- $100.00 of practice money, in cents
local STAKES = {100, 200, 500, 1000, 2000, 2500, 5000}
local REAL_STAKES = {500, 1000, 2000, 2500, 5000, 10000}  -- the agent's smallest bet is $5
local PIN_MS = 10 * 60 * 1000                         -- a PIN that worked is kept in memory this long
local HAS_MESH = mesh ~= nil

local C = {
  text = 0xF2F2F2, dim = 0x8C8C91, faint = 0x2C2C30, surf = 0x141416, acc = 0x8FD0FF,
  bandP = 0x0C1D27, bandR = 0x2A1707, orange = 0xFF9F45,
}
local M = 16                 -- side margin
local IW = ui.W - 2 * M      -- inner width
local ROW = 44               -- list row height

---------------------------------------------------------------------------------------------------
-- Practice money, kept on the badge (storage, 16 KB)

local S = storage.get("s")
if type(S) ~= "table" or type(S.cash) ~= "number" then S = {} end
S.cash = S.cash or START
S.bets = type(S.bets) == "table" and S.bets or {}
S.ch = type(S.ch) == "table" and S.ch or {}
S.seq = S.seq or 0
local function save() storage.set("s", S) end

local function openBets()
  local out = {}
  for _, b in ipairs(S.bets) do if b.st == "o" then out[#out + 1] = b end end
  return out
end

-- Keep storage small: every open bet, the latest closed ones, the latest challenges.
local function trim()
  local closed = 0
  for i = #S.bets, 1, -1 do
    if S.bets[i].st ~= "o" then
      closed = closed + 1
      if closed > 8 then table.remove(S.bets, i) end
    end
  end
  while #S.ch > 12 do table.remove(S.ch) end
end

---------------------------------------------------------------------------------------------------
-- Formatting

local function money(c)
  c = math.tointeger(c) or math.floor(c)
  local neg = c < 0
  if neg then c = -c end
  return (neg and "-" or "") .. string.format("$%d.%02d", c // 100, c % 100)
end
local function signed(c) return (c >= 0 and "+" or "-") .. money(math.abs(c)) end
local function odds(b) return (b and b > 0) and string.format("%.2f", 1000 / b) or "-" end
-- The chance a price stands for (b is the price in thousandths of a dollar).
local function chance(b)
  if not b or b <= 0 then return "-" end
  local p = math.floor(b / 10 + 0.5)
  if p < 1 then return "<1%" end
  if p > 99 then return "99%" end
  return string.format("%d%%", p)
end
-- What a bet is worth at sell price x (thousandths): stake / buy price * sell price.
local function worth(b, x) return (b.a * x) // b.b end

-- Rough widths of the badge's fonts, to cut text before it wraps.
local CHAR = {[12] = 7, [14] = 8, [20] = 11, [32] = 18}
local function fit(s, w, size)
  local n = w // CHAR[size]
  if #s <= n then return s end
  return s:sub(1, math.max(n - 3, 1)) .. "..."
end

-- A side's name: the full one when it fits, else the short one.
local function nm(sd, w, size)
  if sd.f and sd.f ~= "" and #sd.f * CHAR[size] <= w then return sd.f end
  return fit(sd.n, w, size)
end
local function backed(sd) return sd.n == "Draw" and "the draw" or (nm(sd, 200, 14) .. " to win") end
-- A stored bet's side and game, with full names when they fit (bets from before keep short ones).
local function betName(b)
  if b.n == "Draw" then return "Draw" end
  return ((b.f and #b.f * CHAR[14] <= 150) and b.f or b.n) .. " to win"
end
local function betVs(b) return b.vf or b.v end
local function sideTitle(sd) return sd.n == "Draw" and "Draw" or (nm(sd, 140, 20) .. " to win") end

-- "Frosinone v Lazio", or "Frosinone 0-3 Lazio" with the score.
local function matchup(g, w, size, withScore)
  local a, c = g.s[1], g.s[#g.s]
  local mid = (withScore and g.live == 1 and g.sc ~= "") and (" " .. g.sc .. " ") or " v "
  local full = ((a.f and a.f ~= "") and a.f or a.n) .. mid .. ((c.f and c.f ~= "") and c.f or c.n)
  if #full * CHAR[size] <= w then return full end
  return fit(a.n .. mid .. c.n, w, size)
end

local board, boardAt = nil, 0
local function now()
  local t = sys.time()
  if t then return t end
  if board then return board.t + (sys.millis() - boardAt) // 1000 end
  return nil
end
local function startsIn(at)
  local n = now()
  if not at or not n then return "" end
  local m = math.floor((at - n) / 60)
  if m <= 1 then return "Starting" end
  if m < 60 then return "In " .. m .. "m" end
  local h = m // 60
  if h < 24 then return "In " .. h .. "h " .. (m % 60) .. "m" end
  return "In " .. (h // 24) .. "d"
end
local function when(g) return g.live == 1 and g.pd or startsIn(g.at) end

local function why(e)
  e = tostring(e)
  if e:find(" ") and e:sub(-1) == "." then return e:sub(1, -2) end   -- Sesame's own words
  if e == "offline" then return "Offline. Waiting for Wi-Fi" end
  if e == "not linked" then return "Claim this badge to go online" end
  if e == "denied" then return "Not allowed on this badge yet" end
  if e == "too fast" or e == "busy" then return "Busy, trying again" end
  return "Could not reach Sesame (" .. tostring(e) .. ")"
end

local function pulse()
  if not led then return end
  led.fill(0x8F, 0xD0, 0xFF)
  timer.after(160, led.off)
end

---------------------------------------------------------------------------------------------------
-- The radio: the mesh and Wi-Fi share it. Opening an app with the mesh takes the radio from a
-- Wi-Fi network on another channel. Give it back to Wi-Fi for live games, and take it for the mesh
-- only while the Nearby tab is open. Checked every second from mesh.info(), not from a flag of our
-- own, because the badge can take the radio again after we gave it back.

local meshPaused = false   -- only for badges without mesh.info (before Solana OS 1.0.0)
local function wantWifi()
  if not (HAS_MESH and mesh.pause) then return end
  if mesh.info then
    local i = mesh.info()
    if not i.online and not i.paused then mesh.pause() end
  elseif not meshPaused then
    mesh.pause(); meshPaused = true
  end
end
local function wantMesh()
  if not (HAS_MESH and mesh.resume) then return end
  if mesh.info then
    if mesh.info().paused then mesh.resume() end
  elseif meshPaused then
    mesh.resume(); meshPaused = false
  end
end
local function sharing()   -- true when looking for badges stops live data
  return HAS_MESH and mesh.info and not mesh.info().online
end
-- Wi-Fi joined and the badge server reachable (Wi-Fi rejoins a few seconds after mesh.pause).
local function connected() return not (badge and badge.online) or badge.online() end
wantWifi()

---------------------------------------------------------------------------------------------------
-- Network

local busy = {}
local function get(key, path, cb)
  if busy[key] then return end
  busy[key] = true
  http.get(API .. path, function(ok, res)
    busy[key] = nil
    if not ok then cb(nil, res) return end
    if res.status ~= 200 then cb(nil, "status " .. tostring(res.status)) return end
    local v = json.decode(res.body)
    if type(v) ~= "table" then cb(nil, "bad answer") return end
    cb(v)
  end)
end

-- Signed requests: the badge server signs which badge and owner sent them, so Sesame knows who asks.
local function post(key, path, body, cb)
  if busy[key] then return end
  busy[key] = true
  http.post(API .. path, body or {}, function(ok, res)
    busy[key] = nil
    if not ok then cb(nil, res) return end
    local v = json.decode(res.body or "")
    if res.status ~= 200 then cb(nil, type(v) == "table" and v.error or ("status " .. tostring(res.status)), v) return end
    if type(v) ~= "table" then cb(nil, "bad answer") return end
    cb(v)
  end)
end

---------------------------------------------------------------------------------------------------
-- The agent: real money, only while paired and switched on

local mode = "practice"   -- "real" only after the owner switches it on in the Agent tab
local A = nil             -- from /me: paired, exp, status, daily, perBet, used, left (cents), orders
local pin, pinAt = nil, 0
local function real() return mode == "real" and A ~= nil and A.paired == 1 end

---------------------------------------------------------------------------------------------------
-- Chrome: the mode band on every screen, and the tabs

ui.bg(0x000000)
local band = ui.rect(0, 0, ui.W, 16, {color = C.bandP})
local bannerL = ui.label(M, 2, "", {size = 12, color = C.acc})
local cashL = ui.label(M, 2, "", {size = 12, color = C.acc, w = IW, align = "right"})
local function showCash()
  if real() then
    band:color(C.bandR); bannerL:color(C.orange); cashL:color(C.orange)
    bannerL:text("Real money, your agent")
    cashL:text(money(A.left) .. " left")
  else
    band:color(C.bandP); bannerL:color(C.acc); cashL:color(C.acc)
    bannerL:text("Demo mode, no real money")
    cashL:text(money(S.cash))
  end
end
showCash()

local TABS = HAS_MESH and {"Games", "My bets", "Nearby", "Agent"} or {"Games", "My bets", "Agent"}
local SCREENS = HAS_MESH and {"games", "bets", "near", "agent"} or {"games", "bets", "agent"}
local TAB_X = HAS_MESH and {16, 85, 162, 236} or {16, 85, 162}
local TAB_W = HAS_MESH and {49, 57, 54, 44} or {49, 57, 44}
local function tabOf(name) for i, n in ipairs(SCREENS) do if n == name then return i end end return 1 end
local tabL = {}
for i, name in ipairs(TABS) do tabL[i] = ui.label(TAB_X[i], 26, name, {size = 14, color = C.dim}) end
local under = ui.rect(TAB_X[1], 45, TAB_W[1], 2, {color = C.acc, radius = 1})
local function showTabs(on, active)
  for i, l in ipairs(tabL) do
    l:show(on)
    l:color(i == active and C.text or C.dim)
  end
  under:show(on)
  if on then
    under:pos(TAB_X[active], 45)
    under:size(TAB_W[active], 2)
  end
end

---------------------------------------------------------------------------------------------------
-- Screens. Each one makes its objects and removes them when it goes.

local objs = {}
local L = nil        -- the screen's list, if it has one
local rows = {}      -- what each list row stands for
local function keep(o) objs[#objs + 1] = o; return o end
local function clear()
  for _, o in ipairs(objs) do o:remove() end
  objs = {}
  L = nil
end

-- A list drawn as rows of 44 px: a title and a line under it, and on the right either one big
-- value (a score) or a value with a line under it. The chosen row sits on a soft panel.
-- Items: {title, sub, big, right, rsub, quiet}; quiet rows (messages) are not highlighted.
local function listDraw()
  if not L then return end
  local items = L.items
  local n = #items
  if L.sel > n then L.sel = math.max(n, 1) end
  if L.sel <= L.off then L.off = L.sel - 1 end
  if L.sel > L.off + #L.r then L.off = L.sel - #L.r end
  for i, r in ipairs(L.r) do
    local it = items[L.off + i] or {}
    local rw = math.max(#(it.big or "") * CHAR[20], #(it.right or "") * CHAR[14], #(it.rsub or "") * CHAR[14])
    local tw = IW - (rw > 0 and rw + 12 or 0)
    r.t:text(fit(it.title or "", tw, 14))
    r.s:text(fit(it.sub or "", tw, 14))
    r.b:text(it.big or "")
    r.rt:text(it.right or "")
    r.rs:text(it.rsub or "")
  end
  local it = items[L.sel]
  L.hl:show(it ~= nil and not it.quiet)
  L.hl:pos(8, L.y + (L.sel - L.off - 1) * ROW)
  -- A thin marker on the right edge when there are more rows than fit.
  local h = #L.r * ROW
  L.bar:show(n > #L.r)
  if n > #L.r then
    local th = math.max(12, h * #L.r // n)
    L.bar:size(2, th)
    L.bar:pos(ui.W - 4, L.y + (h - th) * L.off // (n - #L.r))
  end
end

local function listMake(y, n, items, onSel)
  L = {y = y, items = items, sel = 1, off = 0, onSel = onSel, r = {}}
  L.hl = keep(ui.rect(8, y, ui.W - 16, ROW, {color = C.surf, radius = 10}))
  L.bar = keep(ui.rect(ui.W - 4, y, 2, 12, {color = C.faint, radius = 1}))
  for i = 1, n do
    local ry = y + (i - 1) * ROW
    L.r[i] = {
      t = keep(ui.label(M, ry + 7, "", {size = 14, color = C.text})),
      s = keep(ui.label(M, ry + 25, "", {size = 14, color = C.dim})),
      b = keep(ui.label(M, ry + 12, "", {size = 20, color = C.text, w = IW, align = "right"})),
      rt = keep(ui.label(M, ry + 7, "", {size = 14, color = C.text, w = IW, align = "right"})),
      rs = keep(ui.label(M, ry + 25, "", {size = 14, color = C.dim, w = IW, align = "right"})),
    }
  end
  listDraw()
end

local function setRows(items, refs)
  rows = refs or {}
  if not L then return end
  L.items = items
  listDraw()
end

-- Small marks drawn on a canvas (Solana OS 0.5.9): the stake arrows and the placed tick.
local function chevron(cx, y, up)
  if not ui.canvas then return nil end
  local c = keep(ui.canvas(cx - 7, y, 14, 8, {scale = 1}))
  c:clear()
  for d = 0, 1 do
    if up then c:line(1, 6 + d, 7, d, C.dim); c:line(7, d, 13, 6 + d, C.dim)
    else c:line(1, d, 7, 6 + d, C.dim); c:line(7, 6 + d, 13, d, C.dim) end
  end
  return c
end
local function tick(cx, y)
  if not ui.canvas then return end
  local c = keep(ui.canvas(cx - 12, y, 24, 24, {scale = 1}))
  c:clear()
  for py = 0, 23 do
    for px = 0, 23 do
      local d = math.sqrt((px - 11.5) ^ 2 + (py - 11.5) ^ 2)
      if d >= 10.2 and d <= 11.6 then c:pixel(px, py, C.acc) end
    end
  end
  for d = 0, 1 do c:line(7, 12 + d, 10, 15 + d, C.acc); c:line(10, 15 + d, 16, 9 + d, C.acc) end
end

local screen, tab = nil, 1
local openTab, openSide, openStake, openPlaced, openPick, openQR, loadMe
local warned = false   -- the radio note shows once a session

-- Games ------------------------------------------------------------------------------------------

local status = "Loading games..."
local seenScore = {}

local function gameRow(g)
  local it = {title = matchup(g, 220, 14, false)}
  if g.live == 1 then
    it.sub = (g.pd ~= "" and g.pd ~= "Live") and (g.lg .. ", " .. g.pd) or g.lg
    if g.sc ~= "" then it.big = g.sc else it.right = "Live" end
  else
    it.sub = g.lg
    it.right = startsIn(g.at)
  end
  return it
end

local function gamesRows()
  if not board or #board.g == 0 then return {{title = board and "No games right now" or status, quiet = true}}, {} end
  local items, refs = {}, {}
  for _, g in ipairs(board.g) do items[#items + 1] = gameRow(g); refs[#refs + 1] = g end
  return items, refs
end

local G = {}   -- the open game screen's labels, updated in place
local cur = {id = nil, side = 1, stake = 3, closed = false}

local function findGame(id)
  for _, g in ipairs(board and board.g or {}) do if g.id == id then return g end end
end

-- Real stakes: $5 up to the agent's per-bet cap and what is left today.
local function stakes()
  if not real() then return STAKES end
  local out = {}
  for _, c in ipairs(REAL_STAKES) do if c <= A.perBet and c <= A.left then out[#out + 1] = c end end
  return out
end

-- Step 1, pick a side: the game, a bar split by chance, and each side's chance. LEFT/RIGHT picks.
local function sideDraw(g)
  if screen ~= "side" then return end
  local st = cur.closed and "Closed" or when(g)
  G.st:text(st)
  G.lg:text(fit(g.lg, IW - #st * CHAR[14] - 12, 14))
  G.title:text(matchup(g, IW, 20, true))
  for i, sd in ipairs(g.s) do
    if G.ch[i] then
      local on = i == cur.side
      G.ch[i]:text(chance(sd.b))
      G.ch[i]:color(on and C.acc or C.text)
      G.nm[i]:text(nm(sd, #g.s == 2 and 140 or 100, 14))
      G.nm[i]:color(on and C.text or C.dim)
    end
  end
  -- The bar: one segment a side, as wide as its chance, at least 6 px.
  local n = math.min(#g.s, 3)
  local avail = IW - 4 * (n - 1)
  local sum = 0
  for i = 1, n do sum = sum + (g.s[i].b or 0) end
  local ws, used, big = {}, 0, 1
  for i = 1, n do
    ws[i] = sum > 0 and math.max(6, (avail * (g.s[i].b or 0)) // sum) or avail // n
    used = used + ws[i]
    if ws[i] > ws[big] then big = i end
  end
  ws[big] = ws[big] + (avail - used)
  local x = M
  for i = 1, 3 do
    local r = G.bar[i]
    if i <= n then
      r:show(true); r:pos(x, 94); r:size(ws[i], 4)
      r:color(i == cur.side and C.acc or C.faint)
      x = x + ws[i] + 4
    else
      r:show(false)
    end
  end
end

openSide = function(g)
  clear(); screen = "side"
  showTabs(false)
  cur.id, cur.closed = g.id, false
  if cur.side > #g.s then cur.side = 1 end
  G = {ch = {}, nm = {}, bar = {}}
  G.lg = keep(ui.label(M, 30, "", {size = 14, color = C.dim}))
  G.st = keep(ui.label(M, 30, "", {size = 14, color = C.text, w = IW, align = "right"}))
  G.title = keep(ui.label(M, 50, "", {size = 20, color = C.text}))
  for i = 1, 3 do G.bar[i] = keep(ui.rect(M, 94, 6, 4, {color = C.faint, radius = 2})) end
  local pos = #g.s == 2 and {{M, "left"}, {ui.W - M - 120, "right"}}
    or {{M, "left"}, {(ui.W - 120) // 2, "center"}, {ui.W - M - 120, "right"}}
  for i = 1, math.min(#g.s, 3) do
    G.ch[i] = keep(ui.label(pos[i][1], 112, "", {size = 32, color = C.text, w = 120, align = pos[i][2]}))
    G.nm[i] = keep(ui.label(pos[i][1], 152, "", {size = 14, color = C.dim, w = 120, align = pos[i][2]}))
  end
  ui.hint("LEFT/RIGHT pick   SELECT stake")
  sideDraw(g)
end

-- Step 2, the stake: what you back, the amount (UP/DOWN), and what it returns.
local function stakeDraw()
  if screen ~= "stake" then return end
  local g = findGame(cur.id)
  if not g then G.ret:text("Closed for new bets") return end
  local sd = g.s[cur.side]
  local list_ = stakes()
  if cur.stake > #list_ then cur.stake = math.max(#list_, 1) end
  local a = list_[cur.stake]
  G.title:text(sideTitle(sd))
  G.ch:text(chance(sd.b))
  G.sub:text(fit(matchup(g, 200, 14, true) .. ", " .. when(g), IW, 14))
  G.amt:text(a and money(a) or "-")
  if G.up then G.up:show(a ~= nil and cur.stake < #list_) end
  if G.dn then G.dn:show(a ~= nil and cur.stake > 1) end
  local msg
  if cur.closed then msg = "Closed for new bets"
  elseif not sd.b then msg = "No price on this side right now"
  elseif real() and A.status ~= "on" then msg = "Your agent is paused"
  elseif not a then msg = "Today's limit is used"
  else msg = "Returns " .. money(a * 1000 // sd.b) end
  G.ret:text(msg)
end

openStake = function()
  local g = findGame(cur.id)
  if not g or cur.closed then ui.toast("Closed for new bets") return end
  if not g.s[cur.side].b then ui.toast("No price on this side right now") return end
  clear(); screen = "stake"
  showTabs(false)
  G = {}
  G.title = keep(ui.label(M, 30, "", {size = 20, color = C.text}))
  G.ch = keep(ui.label(M, 30, "", {size = 20, color = C.acc, w = IW, align = "right"}))
  G.sub = keep(ui.label(M, 56, "", {size = 14, color = C.dim}))
  G.up = chevron(ui.W // 2, 90, true)
  G.amt = keep(ui.label(0, 106, "", {size = 32, color = C.text, w = ui.W, align = "center"}))
  G.dn = chevron(ui.W // 2, 148, false)
  G.ret = keep(ui.label(0, 176, "", {size = 14, color = C.text, w = ui.W, align = "center"}))
  ui.hint("UP/DOWN amount   SELECT place bet")
  stakeDraw()
end

-- After a bet: a tick, what happened, and where to see it.
openPlaced = function(title, l1, l2)
  clear(); screen = "placed"
  showTabs(false)
  tick(ui.W // 2, 58)
  keep(ui.label(0, 98, fit(title, IW, 20), {size = 20, color = C.text, w = ui.W, align = "center"}))
  keep(ui.label(0, 130, fit(l1, IW, 14), {size = 14, color = C.text, w = ui.W, align = "center"}))
  keep(ui.label(0, 150, fit(l2, IW, 14), {size = 14, color = C.dim, w = ui.W, align = "center"}))
  ui.hint(real() and "SELECT agent   CANCEL games" or "SELECT my bets   CANCEL games")
end

-- A real bet: the agent places it, inside its limits. The PIN goes with it; one that worked is
-- kept in memory for 10 minutes, never stored.
local function sendReal(g, sd, a, p)
  ui.toast("Sending to your agent")
  post("bet", "bet", {g = g.id, m = sd.m, a = a // 100, pin = p}, function(v, e, raw)
    if not v then
      if type(raw) == "table" and raw.ended == 1 then
        A, mode, pin = {paired = 0}, "practice", nil
        showCash()
        if screen == "stake" then stakeDraw() end
      elseif tostring(e):find("PIN") then
        pin = nil
      end
      ui.toast(fit(why(e), 300, 14))
      return
    end
    pin, pinAt = p, sys.millis()
    pulse()
    openPlaced("Sent to your agent", money(a) .. " on " .. backed(sd), "At " .. odds(sd.b) .. " or better")
    timer.after(4000, function() loadMe() end)
  end)
end

local function placeReal(g, sd, a)
  if A.status ~= "on" then ui.toast("Your agent is paused. Turn it on in Sesame") return end
  if not a then ui.toast("Today's limit is used") return end
  ui.confirm("Bet " .. money(a) .. " of real money on " .. backed(sd) .. " at " .. odds(sd.b) .. " or better?", function(yes)
    if not yes then return end
    if pin and sys.millis() - pinAt < PIN_MS then sendReal(g, sd, a, pin) return end
    ui.input("Your PIN", 4, function(text)
      if not text then return end
      if not text:match("^%d%d%d%d$") then ui.toast("The PIN is 4 digits") return end
      sendReal(g, sd, a, text)
    end)
  end)
end

-- Practice: the stake screen is the confirmation, SELECT places it.
local function place()
  local g = findGame(cur.id)
  if not g or cur.closed then ui.toast("Closed for new bets") return end
  local sd = g.s[cur.side]
  local a = stakes()[cur.stake]
  if not sd.b then ui.toast("No price on this side right now") return end
  if real() then placeReal(g, sd, a) return end
  if a > S.cash then ui.toast("You have " .. money(S.cash) .. " of practice money") return end
  if #openBets() >= 20 then ui.toast("Cash out a bet first, 20 at most") return end
  S.seq = S.seq + 1
  table.insert(S.bets, 1, {i = S.seq, g = g.id, m = sd.m, n = sd.n, f = sd.f, v = g.s[1].n .. " v " .. g.s[#g.s].n,
    vf = matchup(g, 200, 14, false), a = a, b = sd.b, st = "o"})
  S.cash = S.cash - a
  trim(); save(); showCash()
  pulse()
  openPlaced("Bet placed", money(a) .. " on " .. backed(sd), "Returns " .. money(a * 1000 // sd.b))
end

local function loadBoard(after)
  if not connected() then
    if not board then status = "Connecting to Wi-Fi..."; if screen == "games" then setRows(gamesRows()) end end
    if after then after(false) end
    return
  end
  get("board", "board", function(v, e)
    if not v then
      status = why(e)
      if screen == "games" then setRows(gamesRows()) end
      if after then after(false) end
      return
    end
    board, boardAt = v, sys.millis()
    -- A score change on a game you hold lights the badge for a moment.
    local held = {}
    for _, b in ipairs(openBets()) do held[b.g] = true end
    for _, g in ipairs(board.g) do
      if held[g.id] and seenScore[g.id] and seenScore[g.id] ~= g.sc then pulse() end
      seenScore[g.id] = g.sc
    end
    if screen == "games" then setRows(gamesRows()) end
    if screen == "side" or screen == "stake" then
      local g = findGame(cur.id)
      cur.closed = g == nil
      if g and screen == "side" then sideDraw(g) end
      if screen == "side" and not g then G.st:text("Closed") end
      stakeDraw()
    end
    if after then after(true) end
  end)
end

-- My bets ----------------------------------------------------------------------------------------

local V = {}       -- market id -> {x =, r =}, from /bets
local VG = {}      -- game id -> {sc =, pd =, live =, end =}
local rot = 0      -- which games to ask about next, when there are more than 6

local function betsRows()
  local items, refs = {}, {}
  for _, b in ipairs(S.bets) do
    if b.st == "o" then
      local v, gs = V[b.m], VG[b.g]
      local it = {title = betName(b), sub = betVs(b)}
      if v and v.r == 1 then
        it.right, it.rsub = money(worth(b, 1000)), "Won"
      elseif v and v.r == 0 then
        it.right, it.rsub = "$0.00", "Lost"
      elseif v and v.x then
        if gs and gs.live == 1 and gs.sc and gs.sc ~= "" then it.sub = (betVs(b):gsub(" v ", " " .. gs.sc .. " ", 1)) end
        it.right, it.rsub = money(worth(b, v.x)), "Paid " .. money(b.a)
      else
        it.right, it.rsub = "-", "Paid " .. money(b.a)
      end
      items[#items + 1] = it
      refs[#refs + 1] = b
    end
  end
  for _, b in ipairs(S.bets) do
    if b.st ~= "o" and #items < 14 then
      items[#items + 1] = {title = betName(b), sub = betVs(b),
        right = signed(b.cv - b.a), rsub = b.cv > 0 and "Cashed out" or "Lost"}
      refs[#refs + 1] = false
    end
  end
  if #openBets() == 0 and S.cash < 100 then
    items[#items + 1] = {title = "Start over", sub = "With $100.00 of practice money"}
    refs[#refs + 1] = "reset"
  end
  if #items == 0 then
    items[1] = {title = "No practice bets yet", sub = "Open a game to place one", quiet = true}
    refs[1] = false
  end
  return items, refs
end

local function loadBets()
  local pairs_, games, seen = {}, {}, {}
  local function want(g, m)
    if seen[g .. ":" .. m] then return end
    seen[g .. ":" .. m] = true
    if not games[g] then games[g] = true; games[#games + 1] = g end
    pairs_[#pairs_ + 1] = {g, m}
  end
  for _, b in ipairs(openBets()) do want(b.g, b.m) end
  for _, c in ipairs(S.ch) do if c.st == "o" then want(c.g, c.m) end end
  if #games == 0 then return end
  -- Up to 6 games a call: take the next 6, in turn.
  local pick = {}
  for k = 0, math.min(#games, 6) - 1 do pick[games[(rot + k) % #games + 1]] = true end
  rot = (rot + 6) % #games
  local parts = {}
  for _, p in ipairs(pairs_) do if pick[p[1]] then parts[#parts + 1] = p[1] .. ":" .. p[2] end end
  get("bets", "bets?g=" .. table.concat(parts, ","), function(v)
    if not v or type(v.g) ~= "table" then return end
    for gid, h in pairs(v.g) do
      VG[gid] = h
      for mid, x in pairs(h.s or {}) do V[mid] = x end
    end
    -- Settle challenges whose market has a result.
    for _, c in ipairs(S.ch) do
      local x = V[c.m]
      if c.st == "o" and x and x.r ~= nil then
        c.st = "d"
        c.won = (x.r == 1) == c.mine
      end
    end
    save()
    if screen == "bets" or screen == "near" then openTab(tab, true) end
  end)
end

local function onBet(b)
  if b == "reset" then
    ui.confirm("Start over with $100.00 of practice money?", function(yes)
      if not yes then return end
      S.cash, S.bets = START, {}
      save(); showCash(); openTab(2, true)
    end)
    return
  end
  if not b then return end
  local v = V[b.m]
  if not v or (v.x == nil and v.r == nil) then ui.toast("Waiting for the live price") return end
  local w = v.r == 1 and worth(b, 1000) or v.r == 0 and 0 or worth(b, v.x)
  local ask = v.r == 1 and ("Collect " .. money(w) .. " of practice money?")
    or v.r == 0 and "Clear this bet?"
    or ("Cash out for " .. money(w) .. " of practice money?")
  ui.confirm(ask, function(yes)
    if not yes or b.st ~= "o" then return end
    b.st, b.cv = "c", w
    S.cash = S.cash + w
    trim(); save(); showCash()
    if w > 0 then ui.toast("Added " .. money(w) .. " of practice money") end
    openTab(2, true)
  end)
end

-- Nearby: challenge a badge next to you ----------------------------------------------------------

local P = {}         -- badge id -> {k = name, at = millis}, badges with Sesame open
local myName = (badge.owner and badge.owner()) or (badge.id and badge.id()) or "A badge"
local pickFor = nil  -- the badge being challenged on the pick screen

local function okId(s) return type(s) == "string" and #s <= 64 and s:match("^[%w_%-]+$") ~= nil end
local function okText(s, n) return type(s) == "string" and #s <= n and s:match("^[%g ]+$") ~= nil end

local function nearRows()
  local items, refs = {}, {}
  local t = sys.millis()
  for id, p in pairs(P) do
    if t - p.at < 10000 then
      items[#items + 1] = {title = p.k, sub = "Sesame is open", right = "Challenge"}
      refs[#refs + 1] = {player = id}
    end
  end
  for _, c in ipairs(S.ch) do
    local them = c.mine and ("against " .. c.n) or c.n
    local me = c.mine and c.n or ("against " .. c.n)
    local sub
    if c.st == "w" then sub = "Sent. Waiting for " .. c.k
    elseif c.st == "o" then sub = "You: " .. me .. ". " .. c.k .. ": " .. them
    else sub = c.won and "You called it" or (c.k .. " called it") end
    items[#items + 1] = {title = "You v " .. c.k .. ", " .. c.v, sub = sub}
    refs[#refs + 1] = false
  end
  if #items == 0 then
    items[1] = {title = "No one nearby yet", sub = "Others need Sesame open on this tab", quiet = true}
    refs[1] = false
  end
  return items, refs
end

local function hello()
  if not HAS_MESH or meshPaused then return end
  mesh.send("*", {t = "hi", k = myName:sub(1, 24)})
end

openPick = function(id)
  local open = openBets()
  if #open == 0 then ui.toast("Place a practice bet first") return end
  clear(); screen = "pick"; pickFor = id
  showTabs(false)
  keep(ui.label(M, 26, fit("Challenge " .. P[id].k .. " on", IW, 14), {size = 14, color = C.dim}))
  local items, refs = {}, {}
  for _, b in ipairs(open) do
    items[#items + 1] = {title = betName(b), sub = betVs(b)}
    refs[#refs + 1] = b
  end
  listMake(48, 3, items, function(i)
    local b = refs[i]
    if not b or not P[pickFor] then return end
    S.seq = S.seq + 1
    local c = {c = myName:sub(1, 6) .. S.seq, id = pickFor, k = P[pickFor].k, g = b.g, m = b.m, n = b.n, v = b.v, mine = true, st = "w"}
    local ok, e = mesh.send(pickFor, {t = "ch", c = c.c, g = c.g, m = c.m, n = c.n, v = c.v, k = myName:sub(1, 24)})
    if not ok then ui.toast("Not sent: " .. tostring(e)) return end
    table.insert(S.ch, 1, c)
    trim(); save()
    ui.toast("Challenge sent")
    openTab(tabOf("near"))
  end)
  rows = refs
  ui.hint("SELECT send   CANCEL back")
end

function on_mesh(from, msg)
  if type(msg) ~= "table" or not okId(from) then return end
  if msg.t == "hi" and okText(msg.k, 24) then
    P[from] = {k = msg.k, at = sys.millis()}
    if screen == "near" then setRows(nearRows()) end
  elseif msg.t == "ch" and okText(msg.k, 24) and okId(msg.g) and okId(msg.m) and okText(msg.n, 24) and okText(msg.v, 48) and okText(msg.c, 16) then
    ui.confirm(msg.k .. " backs " .. msg.n .. " in " .. msg.v .. ". Take the other side?", function(yes)
      mesh.send(from, {t = yes and "ok" or "no", c = msg.c})
      if not yes then return end
      table.insert(S.ch, 1, {c = msg.c, id = from, k = msg.k, g = msg.g, m = msg.m, n = msg.n, v = msg.v, mine = false, st = "o"})
      trim(); save()
      if screen == "near" then setRows(nearRows()) end
    end)
  elseif (msg.t == "ok" or msg.t == "no") and okText(msg.c, 16) then
    for i, c in ipairs(S.ch) do
      if c.c == msg.c and c.id == from and c.st == "w" then
        if msg.t == "ok" then c.st = "o"; ui.toast(c.k .. " took the other side") pulse()
        else table.remove(S.ch, i); ui.toast(c.k .. " said no") end
        save()
        break
      end
    end
    if screen == "near" then setRows(nearRows()) end
  end
end

-- Agent: pair with a Sesame agent for real bets ---------------------------------------------------

local function hoursLeft()
  local n = now()
  if not (A and A.exp and n) then return "" end
  local h = (A.exp - n) // 3600
  return h >= 1 and (h .. "h more") or "under an hour more"
end

local function agentRows()
  if not A then return {{title = "Checking your agent...", quiet = true}}, {false} end
  if A.err then return {{title = A.err, sub = "SELECT to try again"}}, {"retry"} end
  if A.paired ~= 1 then
    return {
      {title = "Pair with your Sesame agent", sub = "Real bets, inside your limits"},
      {title = "Practice money stays here", sub = "Demo mode, no real money"},
    }, {"pair", false}
  end
  local items = {
    {title = mode == "real" and "Real money" or "Practice money", sub = mode == "real" and "SELECT for practice money" or "SELECT for real money"},
    {title = "Today " .. money(A.used) .. " of " .. money(A.daily),
     sub = A.status == "on" and ("Up to " .. money(A.perBet) .. " a bet, paired " .. hoursLeft()) or "Your agent is paused. Turn it on in Sesame"},
  }
  local refs = {"mode", false}
  for _, o in ipairs(A.orders or {}) do
    local state = o.s == "placed" and ("At " .. odds(o.o))
      or o.s == "waiting" and ("Waiting for " .. odds(o.o) .. " or better")
      or (o.n ~= "" and o.n or "Not placed")
    items[#items + 1] = {title = money(o.a) .. " on " .. o.p, sub = state,
      right = o.s == "placed" and "Placed" or o.s == "waiting" and "Waiting" or ""}
    refs[#refs + 1] = false
  end
  items[#items + 1] = {title = "Unpair this badge", sub = "Real bets stop until you pair again"}
  refs[#refs + 1] = "unpair"
  return items, refs
end

loadMe = function()
  post("me", "me", {}, function(v, e)
    if not v then
      if not (A and A.paired == 1) then A = {err = why(e)} end
    else
      A = v
      if A.paired ~= 1 and mode == "real" then mode = "practice"; ui.toast("Pairing ended. Back to practice money") end
    end
    showCash()
    if screen == "agent" then setRows(agentRows()) end
    if screen == "stake" then stakeDraw() end
    if screen == "qr" and A and A.paired == 1 then
      ui.toast("Paired with your agent")
      pulse()
      openTab(tabOf("agent"))
    end
  end)
end

local function onAgent(r)
  if r == "retry" then A = nil; setRows(agentRows()); loadMe()
  elseif r == "pair" then openQR()
  elseif r == "mode" then
    if mode == "real" then
      mode = "practice"; showCash(); setRows(agentRows())
    elseif A.status ~= "on" then
      ui.toast("Your agent is paused. Turn it on in Sesame")
    else
      ui.confirm("Switch to real money? Bets come from your agent, up to " .. money(A.perBet) .. " each.", function(yes)
        if not yes then return end
        mode = "real"; cur.stake = 1
        showCash(); setRows(agentRows())
      end)
    end
  elseif r == "unpair" then
    ui.confirm("Unpair this badge from your agent?", function(yes)
      if not yes then return end
      post("unpair", "unpair", {}, function(v, e)
        if not v then ui.toast(why(e)) return end
        A, mode, pin = {paired = 0}, "practice", nil
        showCash(); setRows(agentRows())
      end)
    end)
  end
end

local Q = {}   -- the pairing screen: the QR on the left, the code and what is happening on the right
local function qrSay(a, b) if Q.s1 then Q.s1:text(a); Q.s2:text(b or "") end end
openQR = function()
  clear(); screen = "qr"
  showTabs(false)
  Q = {at = sys.millis(), done = false}
  keep(ui.label(182, 30, "Scan with", {size = 14, color = C.text}))
  keep(ui.label(182, 48, "your phone", {size = 14, color = C.text}))
  Q.code = keep(ui.label(182, 80, "", {size = 20, color = C.text}))
  Q.s1 = keep(ui.label(182, 112, "", {size = 14, color = C.dim}))
  Q.s2 = keep(ui.label(182, 130, "", {size = 14, color = C.dim}))
  qrSay("Getting", "a code")
  ui.hint("SELECT new code   CANCEL back")
  post("pair", "pair", {}, function(v, e)
    if screen ~= "qr" then return end
    if not v then qrSay("No code yet", "SELECT to retry"); ui.toast(fit(why(e), 300, 14)) return end
    Q.code:text(v.code)
    Q.at = sys.millis()
    if ui.qr then keep(ui.qr(M, 26, 150, v.url)); qrSay("Waiting for", "your phone")
    else qrSay("Update the badge", "to pair") end
  end)
end

-- Tabs -------------------------------------------------------------------------------------------

local HINT = {
  games = "SELECT open   LEFT/RIGHT tabs   CANCEL exit",
  bets = "SELECT cash out   LEFT/RIGHT tabs",
  near = "SELECT challenge   LEFT/RIGHT tabs",
  agent = "SELECT choose   LEFT/RIGHT tabs",
}
local ROWS = {games = gamesRows, bets = betsRows, near = nearRows, agent = agentRows}

openTab = function(i, keepList)
  local was = screen
  local name = SCREENS[i]
  if keepList and L and screen == name then setRows(ROWS[name]()) return end
  clear()
  tab = i
  screen = name
  showTabs(true, i)
  if screen == "near" then wantMesh() elseif was == "near" or was == "pick" then wantWifi() end
  local items, refs = ROWS[name]()
  listMake(56, 3, items, function(k)
    local r = rows[k]
    if screen == "games" and r then openSide(r)
    elseif screen == "bets" then onBet(r)
    elseif screen == "near" and r and r.player then openPick(r.player)
    elseif screen == "agent" then onAgent(r) end
  end)
  rows = refs
  ui.hint(HINT[name])
  if screen == "agent" then loadMe() end
  if screen == "near" then
    hello()
    if sharing() and not warned then warned = true; ui.toast("Live scores pause while you look for badges") end
  end
end

---------------------------------------------------------------------------------------------------
-- Keys and timing

function on_key(k, rep)
  if screen == "side" then
    if k == "back" then openTab(1) return true end
    local g = findGame(cur.id)
    if not g then return true end
    if k == "left" and cur.side > 1 then cur.side = cur.side - 1; sideDraw(g)
    elseif k == "right" and cur.side < math.min(#g.s, 3) then cur.side = cur.side + 1; sideDraw(g)
    elseif k == "select" and not rep then openStake() end
    return true
  end
  if screen == "stake" then
    if k == "back" then
      local g = findGame(cur.id)
      if g then openSide(g) else openTab(1) end
      return true
    end
    if k == "up" and cur.stake < #stakes() then cur.stake = cur.stake + 1; stakeDraw()
    elseif k == "down" and cur.stake > 1 then cur.stake = cur.stake - 1; stakeDraw()
    elseif k == "select" and not rep then place() end
    return true
  end
  if screen == "placed" then
    if k == "select" and not rep then openTab(real() and tabOf("agent") or 2)
    elseif k == "back" then openTab(1) end
    return true
  end
  if screen == "qr" then
    if k == "back" then openTab(tabOf("agent")) elseif k == "select" and not rep then openQR() end
    return true
  end
  -- Lists: UP/DOWN moves, SELECT opens.
  if L and (k == "up" or k == "down") then
    if k == "up" and L.sel > 1 then L.sel = L.sel - 1; listDraw()
    elseif k == "down" and L.sel < #L.items then L.sel = L.sel + 1; listDraw() end
    return true
  end
  if L and k == "select" then
    if not rep then L.onSel(L.sel) end
    return true
  end
  if screen == "pick" then
    if k == "back" then openTab(tabOf("near")) end
    return true
  end
  if rep then return true end
  if k == "left" then openTab(tab > 1 and tab - 1 or #TABS) return true end
  if k == "right" then openTab(tab < #TABS and tab + 1 or 1) return true end
  if k == "back" and tab ~= 1 then openTab(1) return true end
  return false   -- CANCEL on Games closes the app
end

local last = {board = -60000, bets = -60000, hi = 0, rows = 0, me = 0}
timer.every(1000, function()
  local t = sys.millis()
  if screen ~= "near" and screen ~= "pick" then wantWifi() end
  local live = not (screen == "near" or screen == "pick") or not sharing()
  if live and (screen == "games" or screen == "side" or screen == "stake") and t - last.board > 15000 then
    last.board = t
    loadBoard(function(ok) if not ok then last.board = t - 14000 end end)   -- retry in 2 s
  end
  if live and (screen == "bets" or screen == "near") and t - last.bets > 15000 then
    last.bets = t
    loadBets()
  end
  if screen == "near" and t - last.hi > 2000 then last.hi = t; hello(); setRows(nearRows()) end
  if screen == "games" and t - last.rows > 30000 then last.rows = t; setRows(gamesRows()) end   -- "In 25m" moves on
  -- The agent: often while pairing, now and then on its tab, and to keep "left today" right.
  local every = screen == "qr" and 3000 or screen == "agent" and 10000 or real() and 30000 or nil
  if live and every and t - last.me > every then last.me = t; loadMe() end
  if screen == "qr" and t - Q.at > 10 * 60 * 1000 and not Q.done then
    Q.done = true
    qrSay("Code ran out", "SELECT for new")
  end
end)

function on_exit()
  save()
  if led then led.off() end
end

openTab(1)
