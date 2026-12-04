"""Simula chamadas PreToolUse sem executar os comandos recebidos."""

import json
from pathlib import Path
import subprocess
import sys
import unittest


GUARD = Path(__file__).with_name("maestro_guard.py")


class GuardTest(unittest.TestCase):
    def check_call(self, name, arguments, blocked):
        result = subprocess.run(
            [sys.executable, str(GUARD)],
            input=json.dumps({"hook_event_name": "PreToolUse", "tool_name": name,
                              "tool_input": arguments}),
            text=True, capture_output=True, check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        output = json.loads(result.stdout) if result.stdout else {}
        if blocked:
            decision = output["hookSpecificOutput"]
            self.assertEqual(decision["hookEventName"], "PreToolUse")
            self.assertEqual(decision["permissionDecision"], "deny")
        else:
            self.assertEqual(output, {})

    def test_protected_shell_calls(self):
        for command in (
            "git push origin HEAD", "git -C . merge main", "git reset --hard",
            "git clean -fd", "git reset HEAD~1", "git restore .", "git branch -D demo",
            "git status && git checkout -- .", "git stash drop",
            "supabase db push", "npx supabase db reset",
            "supabase migration up --linked", "supabase functions deploy demo",
            "npx vercel --prod", "vercel --cwd /diretorio-inexistente --prod",
            "git status\ngit push origin HEAD", "gh release create demo",
            "rm -rf backups", "cat .env.local",
        ):
            with self.subTest(command=command):
                self.check_call("Bash", {"command": command}, blocked=True)

    def test_safe_shell_calls(self):
        for command in (
            "git status --short", "git switch -c demo", "git merge-base HEAD main",
            "printf '%s' 'git push origin HEAD'", "rg reset README.md",
            "printf '%s' ';' git push origin HEAD",
            "printf '%s' 'linha 1\ngit push origin HEAD'",
            "printf '%s' safe # 'comentário sem fechamento",
            "supabase status", "supabase migration list", "vercel inspect demo",
            "cat .env.example",
        ):
            with self.subTest(command=command):
                self.check_call("Bash", {"command": command}, blocked=False)

    def test_connector_calls(self):
        for name in (
            "mcp__codex_apps__supabase_apply_migration",
            "mcp__supabase__execute_sql",
            "mcp__codex_apps__github_merge_pull_request",
            "mcp__codex_apps__vercel_deploy_to_vercel",
            "mcp__codex_apps__vercel_promote_deployment",
            "mcp__codex_apps__vercel_request_promote",
            "mcp__codex_apps__vercel_request_rollback",
            "mcp__codex_apps__github_enable_auto_merge",
        ):
            with self.subTest(name=name):
                self.check_call(name, {}, blocked=True)

        for name in (
            "mcp__supabase__list_tables", "mcp__codex_apps__supabase_list_migrations",
            "mcp__codex_apps__github_get_pull_request", "mcp__codex_apps__vercel_list_deployments",
        ):
            with self.subTest(name=name):
                self.check_call(name, {}, blocked=False)


if __name__ == "__main__":
    unittest.main()
