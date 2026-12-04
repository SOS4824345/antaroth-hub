"""Bloqueia operações diretas conhecidas em chamadas PreToolUse do Codex."""

import json
from pathlib import PurePosixPath
import re
import shlex
import sys


SEPARATORS = frozenset("();&|\n")
WRAPPERS = {"command", "env", "exec", "npx"}
GIT_GLOBAL_VALUES = {"-C", "-c", "--git-dir", "--work-tree", "--namespace"}
VERCEL_GLOBAL_VALUES = {"--cwd", "--scope", "--token", "-S", "-t", "--local-config", "-A"}

CONNECTOR_OPERATIONS = {
    "supabase": (
        "apply_migration", "execute_sql", "deploy_edge_function", "create_branch",
        "delete_branch", "merge_branch", "rebase_branch", "reset_branch",
        "pause_project", "restore_project", "delete_project", "update_project",
    ),
    "github": (
        "push_files", "create_file", "update_file", "delete_file",
        "create_or_update_file", "merge_pull_request", "create_release",
        "update_release", "delete_release", "delete_branch", "enable_auto_merge",
    ),
    "vercel": (
        "deploy_to_vercel", "create_deployment", "delete_deployment",
        "promote_deployment", "rollback_deployment", "request_promote", "request_rollback",
    ),
}


def shell_commands(command):
    """Reconhece comandos literais simples e listas, sem avaliar código shell."""
    quote = None
    segment = []
    chars = iter(command)
    for char in chars:
        if char == "\\" and quote != "'":
            following = next(chars, "")
            if following != "\n":
                segment.extend((char, following))
        elif quote:
            segment.append(char)
            if char == quote:
                quote = None
        elif char in {"'", '"'}:
            quote = char
            segment.append(char)
        elif char in SEPARATORS or (char == "#" and (not segment or segment[-1].isspace())):
            yield shlex.split("".join(segment))
            segment.clear()
            if char == "#":
                for rest in chars:
                    if rest == "\n":
                        break
        else:
            segment.append(char)
    yield shlex.split("".join(segment))


def subcommand(arguments, options_with_value):
    words = iter(arguments)
    for word in words:
        if word in options_with_value:
            next(words, None)
        elif word == "--":
            return "", []
        elif not word.startswith("-"):
            return word, list(words)
    return "", []


def has_flag(arguments, options, short_flags=""):
    return any(
        word.split("=", 1)[0] in options
        or (word.startswith("-") and not word.startswith("--")
            and any(flag in word[1:] for flag in short_flags))
        for word in arguments
    )


def blocked_git(arguments):
    verb, args = subcommand(arguments, GIT_GLOBAL_VALUES)
    if verb in {"push", "merge", "rebase", "reset", "restore", "filter-branch"}:
        return True
    flags = {
        "clean": ({"--force"}, "f"),
        "checkout": ({"--force", "--"}, "f"),
        "switch": ({"--force", "--discard-changes"}, "fC"),
        "branch": ({"--delete"}, "dD"),
        "commit": ({"--amend"}, ""),
    }
    if verb in flags:
        return has_flag(args, *flags[verb])
    return verb == "stash" and args[:1] in (["drop"], ["clear"])


def private_path(word):
    parts = PurePosixPath(word).parts
    return any(part in {".git", "backups", "private", "imports"} for part in parts) or (
        "data" in parts and "local" in parts
    ) or word.endswith((".backup.json", ".backup.html"))


def blocked_shell(words):
    while words:
        name = PurePosixPath(words[0]).name
        assignment = re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", words[0])
        if name in WRAPPERS or assignment or words[0].startswith("-"):
            words = words[1:]
        else:
            break
    if not words:
        return False

    args = words[1:]
    if name == "git":
        return blocked_git(args)
    if name == "supabase":
        positional = [word for word in args if not word.startswith("-")]
        return tuple(positional[:2]) in {
            ("db", "push"), ("db", "reset"), ("db", "execute"),
            ("migration", "up"), ("migration", "repair"),
            ("functions", "deploy"), ("functions", "delete"),
            ("secrets", "set"), ("secrets", "unset"), ("branches", "delete"),
        }
    if name == "vercel":
        if args[:1] in (["--help"], ["-h"], ["--version"], ["-v"]):
            return False
        verb, _ = subcommand(args, VERCEL_GLOBAL_VALUES)
        return verb in {"", "deploy", "promote", "rollback", "remove", "rm", "alias"}
    if name == "gh":
        return tuple(args[:2]) in {("pr", "merge"), ("release", "create"), ("release", "delete")}
    if name in {"rm", "unlink", "shred"}:
        return any(private_path(word) for word in args)
    if name in {"cat", "head", "tail", "less", "more", "sed", "grep", "rg", "strings"}:
        names = [PurePosixPath(word).name for word in args]
        return any(
            (word == ".env" or word.startswith(".env."))
            and word not in {".env.example", ".env.sample", ".env.template"}
            for word in names
        )
    return False


def denial(event):
    name = event.get("tool_name", "")
    arguments = event.get("tool_input", {})
    if name == "Bash":
        command = arguments.get("command", "")
        if any(blocked_shell(words) for words in shell_commands(command)):
            return "Maestro bloqueou um comando protegido. Preserve os dados e use uma operação segura."
    for connector, operations in CONNECTOR_OPERATIONS.items():
        if any(name in {
            f"mcp__{connector}__{operation}", f"mcp__codex_apps__{connector}_{operation}"
        } for operation in operations):
            return "Maestro bloqueou uma operação protegida no conector."
    return None


def main():
    try:
        reason = denial(json.load(sys.stdin))
    except (AttributeError, TypeError, ValueError):
        reason = "Maestro não conseguiu interpretar a chamada PreToolUse."
    if reason:
        print(json.dumps({"hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": reason,
        }}))


if __name__ == "__main__":
    main()
