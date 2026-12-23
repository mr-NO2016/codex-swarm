# Author: buhongchao
# Run only after a click. No cursor, keyboard, focus changes or window activation.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$element = [System.Windows.Automation.AutomationElement]
$condition = [System.Windows.Automation.PropertyCondition]
$scope = [System.Windows.Automation.TreeScope]
$invoke = [System.Windows.Automation.InvokePattern]::Pattern
$marker = $env:SWARM_CLICK
$label = $env:SWARM_AGENT
if ($marker -cnotmatch '^[a-f0-9]{32}$' -or !$label -or $label.Length -gt 96) { return }

$walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
$controlType = [System.Windows.Automation.ControlType]
$selection = [System.Windows.Automation.SelectionItemPattern]::Pattern
function Get-CodexWindow {
    $node = $element::FocusedElement
    for ($depth = 0; $depth -lt 64 -and $null -ne $node; $depth++) {
        if ($node.Current.ClassName -eq 'Chrome_WidgetWin_1' -and $node.Current.NativeWindowHandle -ne 0) { return $node }
        $node = $walker.GetParent($node)
    }
}
$window = Get-CodexWindow
if (!$window) { return 'blocked' }
$handle = $window.Current.NativeWindowHandle
$exe = (Get-Process -Id $window.Current.ProcessId).Path
if ($exe -notmatch '\\OpenAI\.Codex_[^\\]+\\app\\(ChatGPT|Codex)\.exe$') { return 'unsupported' }

function Get-NamedControl($container, $name, $type, [bool]$allowScrolled = $false) {
    $byName = $condition::new($element::NameProperty, $name)
    foreach ($node in $container.FindAll($scope::Descendants, $byName)) {
        $value = $node.Current
        if (($allowScrolled -or !$value.IsOffscreen) -and $value.ControlType -eq $type -and $value.Name -ceq $name) { $node }
    }
}

# In a desktop iframe the selected Swarm tab may keep OS focus even though
# the byline was clicked. Bind to its one-use marker in the active window.
function Test-SwarmClick {
    $active = Get-CodexWindow
    if (!$active -or $active.Current.NativeWindowHandle -ne $handle) { return $false }
    $tabs = @(Get-NamedControl $window 'Swarm' $controlType::TabItem)
    if ($tabs.Count -ne 1 -or !$tabs[0].GetCurrentPattern($selection).Current.IsSelected) { return $false }
    $clicked = @(Get-NamedControl $window ('Swarm ' + $marker) $controlType::Button)
    if ($clicked.Count -ne 1 -or $clicked[0].Current.ClassName -cne 'discussion__person') { return $false }
    $parent = $clicked[0]
    for ($i = 0; $i -lt 8; $i++) {
        $parent = $walker.GetParent($parent)
        if (!$parent) { break }
        if ($parent.Current.ControlType -eq $controlType::Document) { return $parent.Current.Name -ceq 'Swarm' }
    }
    return $false
}
if (!(Test-SwarmClick)) { return 'blocked' }

# Match only the desktop's own subagent activity button, never an arbitrary text or tab.
function Test-SwarmGroupButton($candidate) {
    $style = $candidate.Current.ClassName
    $inline = $style -ceq 'inline cursor-interaction rounded-sm text-start hover:text-default focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring'
    $avatar = $style -cmatch '^chip-[a-zA-Z0-9_-]+ cursor-interaction rounded-sm focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring$'
    if (!$inline -and !$avatar) { return $false }
    $raw = [System.Windows.Automation.TreeWalker]::RawViewWalker
    for ($level = 0; $level -lt 4; $level++) {
        $candidate = $raw.GetParent($candidate)
        if (!$candidate) { return $false }
        if ($candidate.Current.ClassName -ceq 'flex min-w-0 items-start gap-1.5 text-base leading-5 select-none text-secondary') { return $true }
    }
    return $false
}
$zh = -join [char[]](0x6253,0x5f00,0x5b50,0x667a,0x80fd,0x4f53)
$button = [System.Windows.Automation.ControlType]::Button
function Get-TranscriptKey($candidate) {
    for ($depth = 0; $depth -lt 12; $depth++) {
        $candidate = $walker.GetParent($candidate)
        if (!$candidate) { return }
        if (($candidate.Current.ClassName -split ' ') -contains 'thread-scroll-container') {
            if (!$candidate.Current.IsOffscreen) { return ($candidate.GetRuntimeId() -join ':') }
            return
        }
    }
}
function Find-AgentButtons {
    foreach ($name in @(($zh + ' ' + $label), ('Open ' + $label + ' subagent'), $label)) {
        # Chromium keeps expanded rows accessible when the transcript scrolls.
        # Require a visible transcript ancestor even for such rows.
        foreach ($candidate in (Get-NamedControl $window $name $button $true)) {
            $value = $candidate.Current
            if (!$value.IsEnabled) { continue }
            if ($name -ceq $label) {
                if (!(Test-SwarmGroupButton $candidate)) { continue }
            } elseif ($value.ClassName -cne 'w-full cursor-interaction text-start focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring') { continue }
            $key = Get-TranscriptKey $candidate
            if ($key) { [pscustomobject]@{ Button=$candidate; Name=$name; Transcript=$key; Scrolled=$value.IsOffscreen } }
        }
    }
}

# Only expand an unambiguous native subagent group. Do not unfold other activity.
function Get-ClosedAgentGroup {
    $pattern = [System.Windows.Automation.ExpandCollapsePattern]::Pattern
    $filter = $condition::new($element::IsExpandCollapsePatternAvailableProperty, $true)
    $agents = -join [char[]](0x4e2a,0x667a,0x80fd,0x4f53)
    foreach ($group in $window.FindAll($scope::Descendants, $filter)) {
        $props = $group.Current
        if ($props.IsOffscreen -or !$props.IsEnabled -or $props.ControlType -ne $button) { continue }
        if ($props.Name -notmatch ('^\d+\s*(?:' + $agents + '|(?:sub)?agents?\b)')) { continue }
        if (!$props.ClassName.StartsWith('absolute inset-0 cursor-interaction rounded-md bg-transparent ')) { continue }
        if (!(Get-TranscriptKey $group)) { continue }
        $expander = $group.GetCurrentPattern($pattern)
        if ($expander.Current.ExpandCollapseState -eq [System.Windows.Automation.ExpandCollapseState]::Collapsed) { $expander }
    }
}
$hits = @(Find-AgentButtons)
if (!$hits.Count) {
    $groups = @(Get-ClosedAgentGroup)
    if ($groups.Count -eq 1 -and (Test-SwarmClick)) {
        $groups[0].Expand()
        for ($attempt = 0; $attempt -lt 4 -and !$hits.Count; $attempt++) {
            Start-Sleep -Milliseconds 90
            $hits = @(Find-AgentButtons)
        }
        if (!$hits.Count -and (Test-SwarmClick)) { $groups[0].Collapse() }
    }
}
if (!$hits.Count) { return 'missing' }
# The same verified author may have separate started and completed rows.
if (@($hits.Transcript | Select-Object -Unique).Count -ne 1) { return 'ambiguous' }
$hit = $hits | Sort-Object Scrolled | Select-Object -First 1
$target = $hit.Button
$targetName = $hit.Name
$action = $null
if (!$target.TryGetCurrentPattern($invoke, [ref]$action)) { return 'missing' }
if (!(Test-SwarmClick) -or $target.Current.Name -cne $targetName -or
    (Get-TranscriptKey $target) -ne $hit.Transcript) { return 'blocked' }
$action.Invoke()

# Confirm the selected native tab and the author immediately beside its back button.
$tabZh = -join [char[]](0x5b50,0x667a,0x80fd,0x4f53)
$backZh = -join [char[]](0x8fd4,0x56de,0x5b50,0x4ee3,0x7406,0x5217,0x8868)
function Test-AgentHeader {
    foreach ($title in @($tabZh, 'Subagents')) {
        foreach ($tab in (Get-NamedControl $window $title $controlType::TabItem)) {
            if (!$tab.GetCurrentPattern($selection).Current.IsSelected) { continue }
            $backName = if ($title -ceq $tabZh) { $backZh } else { 'Back to subagents' }
            foreach ($back in (Get-NamedControl $window $backName $controlType::Button)) {
                $parent = $walker.GetParent($back)
                if (!$parent) { continue }
                $arrow = $back.Current.BoundingRectangle
                foreach ($item in (Get-NamedControl $parent $label $controlType::Text)) {
                    $rect = $item.Current.BoundingRectangle
                    $mid = $rect.Top + $rect.Height / 2
                    if ($rect.Left -ge $arrow.Right -and $mid -ge $arrow.Top -and $mid -le $arrow.Bottom) { return $true }
                }
            }
        }
    }
    return $false
}
$timer = [Diagnostics.Stopwatch]::StartNew()
do {
    Start-Sleep -Milliseconds 85
    if (Test-AgentHeader) {
        # Keep the previous, already running 0.3.0 host compatible until reload.
        if ($env:SWARM_NAV_VERSION -eq '2') { return 'opened' }
        return 'invoked'
    }
} while ($timer.ElapsedMilliseconds -lt 1450)
return 'unconfirmed'
