// Which top tab is active. Leaf module (no imports) so anything can read it safely.
export let activeTab = 'tasks';
export function setActiveTab(name) { activeTab = name; }
