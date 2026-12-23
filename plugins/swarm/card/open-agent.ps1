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

function Test-SwarmClick {
    $control = $element::FocusedElement
    return ($null -ne $control -and !$control.Current.IsOffscreen -and $control.Current.Name -ceq ('Swarm ' + $marker) -and
        $control.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button)
}
if (!(Test-SwarmClick)) { return }
$walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
$window = $element::FocusedElement
for ($depth = 0; $depth -lt 64 -and $null -ne $window; $depth++) {
    if ($window.Current.ClassName -eq 'Chrome_WidgetWin_1' -and $window.Current.NativeWindowHandle -ne 0) { break }
    $window = $walker.GetParent($window)
}
if (!$window -or $window.Current.ClassName -ne 'Chrome_WidgetWin_1' -or !$window.Current.NativeWindowHandle) { return }
$exe = (Get-Process -Id $window.Current.ProcessId).Path
if ($exe -notmatch '\\OpenAI\.Codex_[^\\]+\\app\\(ChatGPT|Codex)\.exe$') { return }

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
$target = $null
foreach ($name in @(($zh + ' ' + $label), ('Open ' + $label + ' subagent'), $label)) {
    $candidates = $window.FindAll($scope::Descendants, $condition::new($element::NameProperty, $name))
    foreach ($candidate in $candidates) {
        $value = $candidate.Current
        if ($value.ControlType -ne $button -or $value.IsOffscreen -or !$value.IsEnabled -or $value.Name -cne $name) { continue }
        if ($name -ceq $label) {
            if (!(Test-SwarmGroupButton $candidate)) { continue }
        } elseif ($value.ClassName -cne 'w-full cursor-interaction text-start focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring') { continue }
        if ($null -ne $target) { return }
        $target = $candidate
        $targetName = $name
    }
}
if ($null -eq $target -or !(Test-SwarmClick)) { return }
$action = $null
if (!$target.TryGetCurrentPattern($invoke, [ref]$action)) { return }
if ($target.Current.IsOffscreen -or $target.Current.Name -cne $targetName -or !(Test-SwarmClick)) { return }
$action.Invoke()
Write-Output 'invoked'
