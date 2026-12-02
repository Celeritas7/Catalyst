#!/usr/bin/env python3
"""Exact Catalyst source-only OL-3A2B scope, preserving paused deployment."""
from pathlib import Path
import subprocess
BASE='42ec4a3c84279ee2b391dc73541c7c6b27613272'
EXPECTED={'supabase/functions/catalyst-sentence/ol3-entry.ts','supabase/functions/catalyst-sentence/ol3-legacy.ts','tests/ol3a2b-generation.test.ts','tools/check-ol3a2b-scope.py','.github/workflows/ol3a2b-generation.yml','docs/OL-3A2B-KG-COMPATIBILITY.md'}
def git(*args):
 return subprocess.check_output(['git',*args],text=True)
if git('merge-base','origin/main','HEAD').strip()==BASE:
 changes=git('diff','--name-status',BASE,'HEAD').splitlines()
 assert {x.split('\t')[-1] for x in changes}==EXPECTED,changes
 assert all(x.startswith('A\t') for x in changes),changes
 subprocess.run(['git','diff','--check',BASE,'HEAD'],check=True)
entry=Path('supabase/functions/catalyst-sentence/ol3-entry.ts').read_text()
s=Path('supabase/functions/catalyst-sentence/ol3-legacy.ts').read_text()
assert 'makeOL3LegacyHandler' in entry and '@supabase/supabase-js@2.119.2' in entry
assert "'kg_chart_u3_my_access_snapshot'" in s
assert 'kg_chart_is_allowed' not in s
assert "admin.rpc('catalyst_reserve_generation',{p_user_id:owner})" in s
print('OL3A2B_CATALYST_SCOPE_PASS')
