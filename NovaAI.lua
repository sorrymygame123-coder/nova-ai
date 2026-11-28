--[[
	Nova AI – Roblox Studio plugin
	Connects Roblox Studio to the Nova AI computer app.

	How to install:
	  1. In Roblox Studio, open the "Plugins" tab and click "Plugins Folder".
	  2. Put this file (NovaAI.lua) in that folder.
	  3. Restart Roblox Studio. A "Nova AI" button appears in the Plugins tab.
]]

local HttpService = game:GetService("HttpService")
local ChangeHistoryService = game:GetService("ChangeHistoryService")
local LogService = game:GetService("LogService")
local RunService = game:GetService("RunService")
local MarketplaceService = game:GetService("MarketplaceService")

-- Don't run while you're play-testing (only in normal editing)
if RunService:IsRunning() then
	return
end

-- ====== YOUR NOVA AI PROJECT ======
local SUPABASE_URL = "https://lhmxpsotzhauhljssyha.supabase.co"
local SUPABASE_KEY = "sb_publishable_r0fECBAWplZTrgkbr8tT_w_BaXW30H7" -- public key, safe to share
local POLL_SECONDS = 2

-- =========================================================
--  WINDOW
-- =========================================================
local toolbar = plugin:CreateToolbar("Nova AI")
local button = toolbar:CreateButton("NovaAI", "Connect Roblox Studio to Nova AI", "", "Nova AI")
button.ClickableWhenViewportHidden = true

local widget = plugin:CreateDockWidgetPluginGui(
	"NovaAIWidget",
	DockWidgetPluginGuiInfo.new(Enum.InitialDockState.Right, false, false, 300, 260, 240, 200)
)
widget.Title = "Nova AI"

button.Click:Connect(function()
	widget.Enabled = not widget.Enabled
end)
widget:GetPropertyChangedSignal("Enabled"):Connect(function()
	button:SetActive(widget.Enabled)
end)

local BG = Color3.fromRGB(15, 17, 23)
local CARD = Color3.fromRGB(26, 29, 39)
local ACCENT = Color3.fromRGB(107, 124, 255)
local TEXT = Color3.fromRGB(232, 232, 238)
local MUTED = Color3.fromRGB(154, 156, 171)

local root = Instance.new("Frame")
root.Size = UDim2.fromScale(1, 1)
root.BackgroundColor3 = BG
root.BorderSizePixel = 0
root.Parent = widget

local pad = Instance.new("UIPadding")
pad.PaddingTop = UDim.new(0, 12)
pad.PaddingBottom = UDim.new(0, 12)
pad.PaddingLeft = UDim.new(0, 12)
pad.PaddingRight = UDim.new(0, 12)
pad.Parent = root

local list = Instance.new("UIListLayout")
list.Padding = UDim.new(0, 8)
list.SortOrder = Enum.SortOrder.LayoutOrder
list.Parent = root

local function makeLabel(text, size, color, order)
	local l = Instance.new("TextLabel")
	l.Size = UDim2.new(1, 0, 0, 0)
	l.AutomaticSize = Enum.AutomaticSize.Y
	l.BackgroundTransparency = 1
	l.Font = Enum.Font.GothamMedium
	l.TextSize = size
	l.TextColor3 = color
	l.TextWrapped = true
	l.TextXAlignment = Enum.TextXAlignment.Left
	l.Text = text
	l.LayoutOrder = order
	l.Parent = root
	return l
end

local function makeButton(text, color, order)
	local b = Instance.new("TextButton")
	b.Size = UDim2.new(1, 0, 0, 34)
	b.BackgroundColor3 = color
	b.BorderSizePixel = 0
	b.Font = Enum.Font.GothamBold
	b.TextSize = 14
	b.TextColor3 = Color3.new(1, 1, 1)
	b.Text = text
	b.AutoButtonColor = true
	b.LayoutOrder = order
	b.Parent = root
	local c = Instance.new("UICorner")
	c.CornerRadius = UDim.new(0, 8)
	c.Parent = b
	return b
end

makeLabel("✨ Nova AI", 18, TEXT, 1)
local status = makeLabel("Not connected", 13, MUTED, 2)
local help = makeLabel("In the Nova AI computer app, click \"Connect Roblox Studio\" and type the code here:", 13, MUTED, 3)

local codeBox = Instance.new("TextBox")
codeBox.Size = UDim2.new(1, 0, 0, 36)
codeBox.BackgroundColor3 = CARD
codeBox.BorderSizePixel = 0
codeBox.Font = Enum.Font.GothamBold
codeBox.TextSize = 18
codeBox.TextColor3 = TEXT
codeBox.PlaceholderText = "CODE"
codeBox.PlaceholderColor3 = MUTED
codeBox.Text = ""
codeBox.ClearTextOnFocus = false
codeBox.LayoutOrder = 4
codeBox.Parent = root
local boxCorner = Instance.new("UICorner")
boxCorner.CornerRadius = UDim.new(0, 8)
boxCorner.Parent = codeBox

local connectBtn = makeButton("Connect", ACCENT, 5)
local disconnectBtn = makeButton("Disconnect", Color3.fromRGB(42, 46, 59), 6)

local function setStatus(text, color)
	status.Text = text
	status.TextColor3 = color or MUTED
end

local function showConnected(connected)
	help.Visible = not connected
	codeBox.Visible = not connected
	connectBtn.Visible = not connected
	disconnectBtn.Visible = connected
end

-- =========================================================
--  TALKING TO NOVA AI
-- =========================================================
local function rpc(name, body)
	local ok, res = pcall(function()
		return HttpService:RequestAsync({
			Url = SUPABASE_URL .. "/rest/v1/rpc/" .. name,
			Method = "POST",
			Headers = {
				["apikey"] = SUPABASE_KEY,
				["Content-Type"] = "application/json",
			},
			Body = HttpService:JSONEncode(body),
		})
	end)
	if not ok then
		return false, tostring(res)
	end

	local data = nil
	if res.Body and res.Body ~= "" then
		local okJson, decoded = pcall(function()
			return HttpService:JSONDecode(res.Body)
		end)
		if okJson then
			data = decoded
		end
	end

	if not res.Success then
		local message = (type(data) == "table" and data.message) or res.StatusMessage or "Error"
		return false, tostring(message)
	end
	return true, data
end

-- =========================================================
--  RUNNING NOVA'S CODE
-- =========================================================
local function compile(source)
	-- Try loadstring first
	local okLoad, fn, err = pcall(function()
		return loadstring(source, "NovaAI")
	end)
	if okLoad and fn then
		return fn
	end
	if okLoad and err then
		return nil, err -- the code has a mistake in it
	end

	-- loadstring isn't available → use a temporary ModuleScript instead
	local module = Instance.new("ModuleScript")
	module.Name = "NovaAI_Temp"
	module.Source = "return function()\n" .. source .. "\nend"
	module.Parent = game:GetService("ServerStorage")
	local okReq, result = pcall(require, module)
	module:Destroy()
	if okReq and type(result) == "function" then
		return result
	end
	return nil, tostring(result)
end

local function runCode(source)
	local fn, compileErr = compile(source)
	if not fn then
		return false, "The code has a mistake: " .. tostring(compileErr)
	end

	-- Collect everything the code prints
	local output = {}
	local conn = LogService.MessageOut:Connect(function(message)
		if #output < 200 then
			table.insert(output, message)
		end
	end)

	-- Record it so Ctrl+Z can undo Nova's change
	local recording = ChangeHistoryService:TryBeginRecording("Nova AI", "Change made by Nova AI")
	local ok, runErr = pcall(fn)
	if recording then
		ChangeHistoryService:FinishRecording(
			recording,
			ok and Enum.FinishRecordingOperation.Commit or Enum.FinishRecordingOperation.Cancel
		)
	end

	task.wait(0.3) -- let the last prints arrive
	conn:Disconnect()

	local printed = table.concat(output, "\n")
	if ok then
		return true, printed ~= "" and printed or "Done!"
	end
	return false, tostring(runErr) .. (printed ~= "" and ("\n" .. printed) or "")
end

-- =========================================================
--  CONNECTING
-- =========================================================
local token = plugin:GetSetting("NovaToken")
local polling = false

-- The game's real name (published games), otherwise the file name
local cachedPlaceId, cachedPlaceName = nil, nil
local function placeName()
	if game.PlaceId == 0 then
		return game.Name
	end
	if cachedPlaceId ~= game.PlaceId then
		cachedPlaceId = game.PlaceId
		local ok, info = pcall(function()
			return MarketplaceService:GetProductInfo(game.PlaceId)
		end)
		cachedPlaceName = (ok and type(info) == "table" and info.Name) or game.Name
	end
	return cachedPlaceName
end

local function stopPolling(message)
	polling = false
	token = nil
	plugin:SetSetting("NovaToken", nil)
	showConnected(false)
	setStatus(message or "Not connected")
end

local function startPolling()
	if polling or not token then
		return
	end
	polling = true
	showConnected(true)
	setStatus("Connecting...")

	task.spawn(function()
		while polling and token do
			local ok, data = rpc("studio_poll", { p_token = token, p_place = placeName() })
			if not polling then
				break
			end

			if ok then
				setStatus("✅ Connected to Nova AI", Color3.fromRGB(123, 255, 176))
				if type(data) == "table" and data.id and data.code then
					setStatus("⚙️ Running Nova's code...", ACCENT)
					local success, result = runCode(data.code)
					rpc("studio_report", {
						p_token = token,
						p_command_id = data.id,
						p_ok = success,
						p_result = result,
					})
					if success then
						print("[Nova AI] ✅ " .. result)
					else
						warn("[Nova AI] ❌ " .. result)
					end
				end
			elseif string.find(string.lower(data), "not connected") then
				stopPolling("Disconnected. Get a new code in the Nova AI app.")
				break
			elseif string.find(string.lower(data), "http requests") or string.find(string.lower(data), "permission") then
				setStatus("⚠️ Please allow HTTP requests for the Nova AI plugin.", Color3.fromRGB(255, 200, 120))
			else
				setStatus("⚠️ Can't reach Nova AI. Trying again...", Color3.fromRGB(255, 200, 120))
			end

			task.wait(POLL_SECONDS)
		end
	end)
end

connectBtn.Activated:Connect(function()
	local code = codeBox.Text:gsub("%s", "")
	if code == "" then
		setStatus("Type the code from the Nova AI app first.", Color3.fromRGB(255, 123, 123))
		return
	end
	connectBtn.Text = "Connecting..."
	local ok, data = rpc("studio_pair", { p_code = code })
	connectBtn.Text = "Connect"
	if ok and type(data) == "string" then
		token = data
		plugin:SetSetting("NovaToken", token)
		codeBox.Text = ""
		startPolling()
	else
		setStatus("❌ " .. tostring(data), Color3.fromRGB(255, 123, 123))
	end
end)

disconnectBtn.Activated:Connect(function()
	stopPolling("Disconnected.")
end)

plugin.Unloading:Connect(function()
	polling = false
end)

-- Start
showConnected(false)
if token then
	startPolling()
end
