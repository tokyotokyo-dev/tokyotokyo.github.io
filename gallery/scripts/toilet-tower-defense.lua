-- Maclib: one manually confirmed batch against one unit in the local inventory.
-- Server responses and replicated balance are observations, not guaranteed payouts.
local GAME_ID = 5329077236
local RESPONSE_TIMEOUT = 10
local REPLICATION_WAIT = 1
local UI_URL = "https://github.com/biggaboy212/Maclib/releases/latest/download/maclib.txt"
local SLOT = "__opencode_unit_sale_race_maclib_v1"
local OWNER = "opencode:unit-sale-race-maclib:v1"

assert(game.GameId == GAME_ID, "Этот скрипт рассчитан на Skibidi Tower Defense.")
local RS = game:GetService("ReplicatedStorage")
local Players = game:GetService("Players")
local bootJob = game.JobId
local previous = shared[SLOT]
assert(previous == nil or previous.Owner == OWNER, "Имя GUI уже занято другим скриптом.")
if previous then previous:Unload() end

local app = { Owner = OWNER, Alive = true, Busy = false, DialogOpen = false,
    Sent = 0, Tasks = {}, Catalog = {}, Options = { UnitId = "", Count = 2, Expected = 0 } }
shared[SLOT] = app

local function current()
    return app.Alive and shared[SLOT] == app and game.GameId == GAME_ID and game.JobId == bootJob
end

function app:Unload(fromWindow)
    if not self.Alive then return end
    self.Alive = false
    if shared[SLOT] == self then shared[SLOT] = nil end
    for thread in pairs(self.Tasks) do
        if thread ~= coroutine.running() then pcall(task.cancel, thread) end
    end
    table.clear(self.Tasks)
    if self.Window and not fromWindow then self.Window:Unload() end
end

if type(STATE) == "table" and type(STATE.onCleanup) == "function" then
    STATE.onCleanup(function() app:Unload() end)
end

local function notify(message)
    if current() and app.Window then
        app.Window:Notify({ Title = "Unit Sale Race", Description = tostring(message):sub(1, 240), Lifetime = 5 })
    end
end

local function ownedTask(callback)
    local thread
    thread = task.defer(function()
        local ok, message = pcall(function() if current() then callback() end end)
        app.Tasks[thread] = nil
        if not ok then notify(message) end
    end)
    app.Tasks[thread] = true
    return thread
end

local ok, MacLib = pcall(function()
    local source = game:HttpGet(UI_URL)
    assert(current(), "Сеанс изменился во время загрузки GUI.")
    local chunk, compileError = loadstring(source)
    assert(chunk, compileError)
    return chunk()
end)
if not ok or not current() then
    app:Unload()
    error("Загрузка Maclib: " .. tostring(MacLib), 0)
end

local function findChain(root, names)
    for _, name in ipairs(names) do
        root = root and root:FindFirstChild(name)
        if not root then return nil end
    end
    return root
end

local remote = findChain(RS, { "Packages", "_Index", "sleitnick_knit@1.6.0", "knit",
    "Services", "UnitMethodsService", "RF", "SellUnit" })
local replicaModule = findChain(RS, { "Source", "Replica" })
local unitsModule = findChain(RS, { "Index", "Units" })
local pricesModule = findChain(RS, { "Index", "SellPrices" })
local profileOK, replicaAPI = pcall(function()
    assert(replicaModule and replicaModule:IsA("ModuleScript"), "Source.Replica отсутствует.")
    return require(replicaModule)
end)
if not profileOK or not current() then
    app:Unload()
    error("Реплика игрока: " .. tostring(replicaAPI), 0)
end
local indexOK, unitIndex, sellPrices = pcall(function()
    assert(unitsModule and pricesModule, "Индекс юнитов или цен отсутствует.")
    return require(unitsModule), require(pricesModule)
end)
if not indexOK then
    app:Unload()
    error("Индекс игры: " .. tostring(unitIndex), 0)
end

local function readData()
    assert(current(), "Сеанс изменился. Запусти скрипт заново.")
    local player = Players.LocalPlayer
    local replicas = replicaAPI.Replicas
    local replica = player and type(replicas) == "table" and replicas[tostring(player.UserId)]
    local data = replica and replica.Data
    assert(type(data) == "table" and type(data.Units) == "table", "Инвентарь ещё не загружен.")
    assert(type(data.Coins) == "number", "Числовой баланс Coins отсутствует.")
    return data
end

local function inspect(id)
    assert(type(id) == "string" and #id > 0 and #id <= 128, "Выбери юнита из списка.")
    assert(remote and remote:IsA("RemoteFunction") and remote:IsDescendantOf(RS), "SellUnit отсутствует в этом месте.")
    local data = readData()
    local unit = data.Units[id]
    assert(type(unit) == "table", "Этот unitId отсутствует в твоём инвентаре.")
    assert(unit.Equipped == 0 and not unit.Locked, "Сначала сними юнит с экипировки и разблокируй его.")
    return data, unit
end

local function unitPrice(unit)
    local definition = unitIndex[unit.Name]
    local rarity = definition and definition.Rarity or "Common"
    return sellPrices[rarity] or 0, rarity
end

local function collectUnits()
    local rows = {}
    for id, unit in pairs(readData().Units) do
        if type(id) == "string" and type(unit) == "table" and unit.Equipped == 0 and not unit.Locked then
            local price, rarity = unitPrice(unit)
            table.insert(rows, { Id = id, Unit = unit, Price = price, Rarity = rarity })
        end
    end
    table.sort(rows, function(a, b)
        local an, bn = tostring(a.Unit.Name), tostring(b.Unit.Name)
        return an == bn and a.Id < b.Id or an < bn
    end)
    local options, catalog, names = {}, {}, {}
    for _, row in ipairs(rows) do
        local name = tostring(row.Unit.Name or "Unknown")
        names[name] = (names[name] or 0) + 1
        local label = string.format("%s · %s · %s · #%d", name, row.Rarity, row.Price, names[name])
        catalog[label] = row
        table.insert(options, label)
    end
    return options, catalog
end

local initialOptions
initialOptions, app.Catalog = collectUnits()
if #initialOptions == 0 then initialOptions = { "Нет доступных юнитов" } end

app.Window = MacLib:Window({ Title = "Unit Sale Race", Subtitle = "Один юнит · один подтверждённый пакет",
    Size = UDim2.fromOffset(860, 600), DragStyle = 2, DisabledWindowControls = {},
    ShowUserInfo = false, Keybind = Enum.KeyCode.RightControl, AcrylicBlur = false })
app.Window.onUnloaded(function() app:Unload(true) end)
local tab = app.Window:TabGroup():Tab({ Name = "Тест продажи", Image = "rbxassetid://18821914323" })
local left = tab:Section({ Side = "Left" })
local right = tab:Section({ Side = "Right" })
left:Header({ Text = "Параметры" })
local selectedInfo
local function selectUnit(label)
    local row = app.Catalog[label]
    app.Options.UnitId = row and row.Id or ""
    app.Options.Expected = row and row.Price or 0
    if selectedInfo then
        selectedInfo:UpdateBody(row and string.format("%s · %s\nЦена: %s · ID: %s", row.Unit.Name,
            row.Rarity, row.Price, row.Id) or "Нет доступного выбора.")
    end
end
app.UnitDropdown = left:Dropdown({ Name = "Юнит из инвентаря", Search = true, Multi = false,
    Required = true, Options = initialOptions, Default = 1, Callback = selectUnit })
selectedInfo = left:Paragraph({ Header = "Выбранный юнит", Body = "Загрузка выбора..." })
selectUnit(initialOptions[1])
app.CountInput = left:Input({ Name = "Количество вызовов", Placeholder = "2", AcceptedCharacters = "Numeric",
    Callback = function(value)
        local number = tonumber(value)
        if number and number == number and number >= 1 and number < math.huge then
            app.Options.Count = math.floor(number)
            if app.RunButton and not app.Busy then app.RunButton:UpdateName("Abuse ×" .. app.Options.Count) end
        else
            notify("Введи целое количество от 1.")
        end
    end })
left:SubLabel({ Text = "Список показывает только снятых с экипировки и разблокированных юнитов." })
local summary = right:Paragraph({ Header = "Итог", Body = "Продажи ещё не запускались.\nВыбери юнита и нажми Abuse." })
local responses = right:Paragraph({ Header = "Ответы сервера", Body = "Нет отправленных запросов." })
local note = right:Paragraph({ Header = "Наблюдение", Body = "Баланс читается из числовой реплики Coins. Другие начисления в этот момент тоже влияют на дельту." })

local function renderRows(batch)
    local lines = {}
    for i = 1, batch.Count do
        local row = batch.Rows[i]
        local text = batch.TimedOut and "таймаут; ответ ещё ожидается" or "ожидается"
        if row then
            local value = tostring(row.Value)
            if not row.OK and value:find("attempt to index nil with 'Name'", 1, true) then
                value = "юнит уже удалён (Name=nil)"
            end
            text = row.OK and (type(row.Value) .. ": " .. value:sub(1, 80))
                or ("ошибка: " .. value:sub(1, 100))
        end
        lines[i] = tostring(i) .. ". " .. text
    end
    responses:UpdateBody(table.concat(lines, "\n"))
end

local function refreshReport(batch)
    local data = readData()
    local trueCount, falseCount, errors = 0, 0, 0
    for _, row in pairs(batch.Rows) do
        if not row.OK then errors += 1
        elseif row.Value == true then trueCount += 1
        elseif row.Value == false then falseCount += 1 end
    end
    local delta = data.Coins - batch.Before
    local deleted = data.Units[batch.UnitId] == nil
    app.Report = { True = trueCount, False = falseCount, Errors = errors, Delta = delta,
        Expected = batch.Expected, UnitDeleted = deleted, Complete = batch.Pending == 0 }
    summary:UpdateBody(string.format("true: %d · false: %d · ошибки: %d\nЮнит: %s\nМонеты: %s → %s\nДельта: %s · обычная выплата: %s",
        trueCount, falseCount, errors, deleted and "удалён" or "в инвентаре",
        tostring(batch.Before), tostring(data.Coins), tostring(delta), tostring(batch.Expected)))
    note:UpdateBody(string.format("Разница с одной выплатой: %s.\nЭто сравнение баланса, а не журнал серверной транзакции. При поздней репликации нажми «Обновить итог».", tostring(delta - batch.Expected)))
end

local function beginBatch(config)
    if not current() or app.Busy then return end
    local valid, data = pcall(function() return inspect(config.UnitId) end)
    if not valid then notify(data); return end
    local batch = { UnitId = config.UnitId, Count = config.Count, Expected = config.Expected,
        Before = data.Coins, Pending = config.Count, Rows = {}, TimedOut = false }
    app.Batch, app.Busy = batch, true
    app.RunButton:UpdateName("Ожидание ответов...")
    summary:UpdateBody("Пакет отправляется. Баланс до: " .. tostring(batch.Before))
    renderRows(batch)
    for index = 1, batch.Count do
        ownedTask(function()
            local callOK, value = pcall(function()
                assert(current() and app.Batch == batch and remote:IsDescendantOf(RS), "Контекст вызова изменился.")
                app.Sent += 1
                return remote:InvokeServer(batch.UnitId)
            end)
            if not current() or app.Batch ~= batch then return end
            batch.Rows[index] = { OK = callOK, Value = value }
            batch.Pending -= 1
            renderRows(batch)
            if batch.Pending == 0 then
                ownedTask(function()
                    task.wait(REPLICATION_WAIT)
                    if not current() or app.Batch ~= batch then return end
                    local reportOK, message = pcall(refreshReport, batch)
                    app.Busy = false
                    app.RunButton:UpdateName("Abuse ×" .. app.Options.Count)
                    if reportOK then app:RefreshInventory() else notify(message) end
                end)
            end
        end)
    end
    ownedTask(function()
        local deadline = os.clock() + RESPONSE_TIMEOUT
        while current() and app.Batch == batch and batch.Pending > 0 and os.clock() < deadline do task.wait(0.1) end
        if current() and app.Batch == batch and batch.Pending > 0 then
            batch.TimedOut = true
            renderRows(batch)
            summary:UpdateBody("Осталось ответов: " .. batch.Pending .. ". Отправленное уже могло выполниться. Поздние ответы продолжают учитываться; повторный пакет заблокирован.")
        end
    end)
end

function app:RefreshInventory()
    local ok, options, catalog = pcall(collectUnits)
    if not ok then notify(options); return end
    self.Catalog = catalog
    if #options == 0 then options = { "Нет доступных юнитов" } end
    self.UnitDropdown:ClearOptions()
    self.UnitDropdown:InsertOptions(options)
    self.UnitDropdown:UpdateSelection(options[1])
    selectUnit(options[1])
end
app.ListButton = left:Button({ Name = "Обновить список", Callback = function()
    if not app.Busy then app:RefreshInventory() end
end })
app.RunButton = left:Button({ Name = "Abuse ×2", Callback = function()
    if not current() or app.Busy or app.DialogOpen then return end
    local valid, message = pcall(inspect, app.Options.UnitId)
    if not valid then notify(message); return end
    if app.Options.Expected <= 0 then notify("Цена выбранного юнита не найдена."); return end
    local config = { UnitId = app.Options.UnitId, Count = app.Options.Count, Expected = app.Options.Expected }
    app.DialogOpen = true
    app.Window:Dialog({ Title = "Подтвердить продажу",
        Description = string.format("Цена: %s · вызовов: %d\nAbuse отправит продажи выбранного юнита одновременно.", config.Expected, config.Count),
        Buttons = {
            { Name = "Abuse", Callback = function() app.DialogOpen = false; beginBatch(config) end },
            { Name = "Отмена", Callback = function() app.DialogOpen = false end }
        } })
end })
app.RefreshButton = left:Button({ Name = "Обновить итог", Callback = function()
    if app.Busy then notify("Дождись ответов на текущий пакет."); return end
    if not app.Batch then notify("Ещё нет завершённого пакета."); return end
    local reportOK, message = pcall(refreshReport, app.Batch)
    if not reportOK then notify(message) end
end })
left:SubLabel({ Text = "Правый Ctrl — показать/скрыть. Закрытие окна очищает локальные задачи, но не откатывает продажу." })

function app:GetSummary()
    return { Alive = self.Alive, Busy = self.Busy, Sent = self.Sent, Count = self.Options.Count,
        Pending = self.Batch and self.Batch.Pending or 0, Report = self.Report }
end
tab:Select()
return app
