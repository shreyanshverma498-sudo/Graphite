from __future__ import annotations
import ast
import posixpath
import re
from pathlib import Path
from collections import defaultdict

SKIP_DIRS = {
    ".git", ".hg", ".svn", "node_modules", "vendor", "dist", "build",
    "target", ".venv", "venv", "__pycache__", ".next", ".nuxt",
    "coverage", ".pytest_cache", ".mypy_cache", ".idea", ".vscode",
    "Pods", "bin", "obj"
}
TEXT_EXTS = {
    ".py", ".pyi", ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx",
    ".java", ".go", ".rs", ".c", ".h", ".cc", ".cpp", ".hpp", ".hh",
    ".cs", ".php", ".rb", ".swift", ".kt", ".kts", ".scala",
    ".html", ".htm", ".css", ".scss", ".sass", ".less",
    ".json", ".jsonc", ".yaml", ".yml", ".toml", ".ini", ".cfg",
    ".xml", ".md", ".mdx", ".rst", ".txt", ".sql", ".sh", ".bash",
    ".zsh", ".ps1", ".bat", ".dockerfile", ".tf", ".proto", ".graphql",
    ".gql", ".vue", ".svelte", ".env.example"
}
LANG_BY_EXT = {
    ".py":"Python", ".pyi":"Python", ".js":"JavaScript", ".jsx":"JavaScript",
    ".mjs":"JavaScript", ".cjs":"JavaScript", ".ts":"TypeScript", ".tsx":"TypeScript",
    ".java":"Java", ".go":"Go", ".rs":"Rust", ".c":"C", ".h":"C/C++",
    ".cc":"C++", ".cpp":"C++", ".hpp":"C++", ".hh":"C++", ".cs":"C#",
    ".php":"PHP", ".rb":"Ruby", ".swift":"Swift", ".kt":"Kotlin", ".kts":"Kotlin",
    ".scala":"Scala", ".html":"HTML", ".htm":"HTML", ".css":"CSS",
    ".scss":"SCSS", ".sass":"Sass", ".less":"Less", ".json":"JSON",
    ".jsonc":"JSON", ".yaml":"YAML", ".yml":"YAML", ".toml":"TOML",
    ".xml":"XML", ".md":"Markdown", ".mdx":"MDX", ".sql":"SQL",
    ".sh":"Shell", ".bash":"Shell", ".zsh":"Shell", ".ps1":"PowerShell",
    ".tf":"Terraform", ".proto":"Protocol Buffers", ".graphql":"GraphQL",
    ".gql":"GraphQL", ".vue":"Vue", ".svelte":"Svelte"
}
MAX_FILE_BYTES = 1_500_000
MAX_FILES = 25000

def make_id(repo_id: str, kind: str, path: str, line: int = 0, name: str = "") -> str:
    return f"{repo_id}::{kind}::{path}::{line}::{name}"

def _node(repo_id, kind, path, name, line=0, end_line=0, language="", **extra):
    return {
        "id": make_id(repo_id, kind, path, line, name),
        "repo_id": repo_id, "type": kind, "name": name, "path": path,
        "start_line": int(line or 0), "end_line": int(end_line or line or 0),
        "language": language, **extra
    }

def _read_text(path: Path):
    try:
        if path.stat().st_size > MAX_FILE_BYTES:
            return None
        raw = path.read_bytes()
        if b"\x00" in raw[:8192]:
            return None
        return raw.decode("utf-8", errors="replace")
    except (OSError, PermissionError):
        return None

def _walk_files(root: Path):
    found = []
    for current, dirs, names in __import__("os").walk(root):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS and not d.startswith(".git")]
        for name in names:
            p = Path(current) / name
            try:
                if p.is_symlink() or p.stat().st_size > MAX_FILE_BYTES:
                    continue
                rel = p.relative_to(root).as_posix()
                ext = p.suffix.lower()
                if ext in TEXT_EXTS or name.lower() in {"dockerfile", "makefile", "justfile", "license", "readme"}:
                    found.append((p, rel))
            except OSError:
                continue
            if len(found) >= MAX_FILES:
                return found
    return found

def _generic_declarations(text, language):
    patterns = {
        "JavaScript": [
            ("Class", r"\bclass\s+([A-Za-z_$][\w$]*)"),
            ("Function", r"\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)\s*\("),
            ("Function", r"\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>")
        ],
        "TypeScript": [
            ("Interface", r"\binterface\s+([A-Za-z_$][\w$]*)"),
            ("Type", r"\btype\s+([A-Za-z_$][\w$]*)\s*="),
            ("Class", r"\bclass\s+([A-Za-z_$][\w$]*)"),
            ("Function", r"\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)\s*\("),
            ("Function", r"\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>")
        ],
        "Java": [
            ("Interface", r"\binterface\s+(\w+)"),
            ("Enum", r"\benum\s+(\w+)"),
            ("Class", r"\bclass\s+(\w+)"),
            ("Function", r"\b(?:public|private|protected|static|final|synchronized|native|abstract|\s)+[\w<>\[\],.?]+\s+(\w+)\s*\([^;{}]*\)\s*\{")
        ],
        "Go": [
            ("Struct", r"\btype\s+(\w+)\s+struct\b"),
            ("Interface", r"\btype\s+(\w+)\s+interface\b"),
            ("Function", r"\bfunc\s+(?:\([^)]*\)\s*)?(\w+)\s*\(")
        ],
        "Rust": [
            ("Struct", r"\bstruct\s+(\w+)"), ("Enum", r"\benum\s+(\w+)"),
            ("Trait", r"\btrait\s+(\w+)"), ("Function", r"\bfn\s+(\w+)\s*[<(]")
        ],
        "C": [
            ("Struct", r"\bstruct\s+(\w+)"),
            ("Function", r"\b[\w*]+\s+(\w+)\s*\([^;{}]*\)\s*\{")
        ],
        "C++": [
            ("Class", r"\b(?:class|struct)\s+(\w+)"),
            ("Function", r"\b[\w:*&<>]+\s+(\w+)\s*\([^;{}]*\)\s*\{")
        ],
        "C#": [
            ("Interface", r"\binterface\s+(\w+)"), ("Class", r"\bclass\s+(\w+)"),
            ("Record", r"\brecord\s+(\w+)"),
            ("Function", r"\b(?:public|private|protected|internal|static|async|virtual|override|\s)+[\w<>?\[\]]+\s+(\w+)\s*\([^;{}]*\)\s*\{")
        ],
        "PHP": [("Class", r"\bclass\s+(\w+)"), ("Interface", r"\binterface\s+(\w+)"), ("Function", r"\bfunction\s+&?\s*(\w+)\s*\(")],
        "Ruby": [("Class", r"\bclass\s+([A-Z]\w*)"), ("Module", r"\bmodule\s+([A-Z]\w*)"), ("Function", r"\bdef\s+(\w+[!?=]?)")],
        "Swift": [("Class", r"\bclass\s+(\w+)"), ("Struct", r"\bstruct\s+(\w+)"), ("Protocol", r"\bprotocol\s+(\w+)"), ("Function", r"\bfunc\s+(\w+)\s*\(")],
        "Kotlin": [("Class", r"\bclass\s+(\w+)"), ("Interface", r"\binterface\s+(\w+)"), ("Function", r"\bfun\s+(\w+)\s*\(")],
        "Scala": [("Class", r"\bclass\s+(\w+)"), ("Object", r"\bobject\s+(\w+)"), ("Trait", r"\btrait\s+(\w+)"), ("Function", r"\bdef\s+(\w+)\s*\[?")]
    }
    out, seen = [], set()
    for kind, pattern in patterns.get(language, []):
        for m in re.finditer(pattern, text):
            name = m.group(1)
            line = text.count("\n", 0, m.start()) + 1
            key = (kind, name, line)
            if key in seen:
                continue
            seen.add(key)
            out.append((kind, name, line, line))
    return out

def _python_file(repo_id, rel, text, file_node):
    nodes, edges, imports, calls, inheritance = [], [], [], [], []
    try:
        tree = ast.parse(text)
    except SyntaxError:
        return nodes, edges, imports, calls, inheritance

    parents = {}
    for parent in ast.walk(tree):
        for child in ast.iter_child_nodes(parent):
            parents[child] = parent

    symbol_by_ast = {}
    symbol_by_name = defaultdict(list)

    for item in ast.walk(tree):
        if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            kind = "Class" if isinstance(item, ast.ClassDef) else "Function"
            parent = parents.get(item)
            owner = None
            while parent is not None:
                if isinstance(parent, ast.ClassDef):
                    owner = symbol_by_ast.get(parent)
                    break
                parent = parents.get(parent)
            if kind == "Function" and owner:
                kind = "Method"
            node = _node(
                repo_id, kind, rel, item.name, item.lineno,
                getattr(item, "end_lineno", item.lineno), "Python",
                signature=(f"{item.name}(…)" if kind != "Class" else f"class {item.name}"),
                docstring=(ast.get_docstring(item) or "")[:400]
            )
            nodes.append(node)
            symbol_by_ast[item] = node
            symbol_by_name[item.name].append(node)
            parent_id = owner["id"] if owner else file_node["id"]
            edges.append({"source": parent_id, "target": node["id"], "type": "CONTAINS", "confidence": "high"})

    for item in ast.walk(tree):
        if isinstance(item, ast.Import):
            for alias in item.names:
                imports.append((alias.name, item.lineno))
        elif isinstance(item, ast.ImportFrom):
            prefix = "." * (item.level or 0) + (item.module or "")
            imports.append((prefix, item.lineno))
        elif isinstance(item, ast.ClassDef):
            source = symbol_by_ast.get(item)
            if source:
                for base in item.bases:
                    if isinstance(base, ast.Name):
                        inheritance.append((source, base.id, item.lineno))
        elif isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)):
            source = symbol_by_ast.get(item)
            if source:
                for child in ast.walk(item):
                    if isinstance(child, ast.Call):
                        name = child.func.id if isinstance(child.func, ast.Name) else (
                            child.func.attr if isinstance(child.func, ast.Attribute) else None
                        )
                        if name:
                            calls.append((source, name, getattr(child, "lineno", item.lineno)))
    return nodes, edges, imports, calls, inheritance

def _extract_imports(text, language):
    imports = []
    patterns = []
    if language in {"JavaScript", "TypeScript", "Vue", "Svelte"}:
        patterns = [
            r"\bimport\s+(?:[\s\S]*?\s+from\s+)?['\"]([^'\"]+)['\"]",
            r"\bexport\s+[\s\S]*?\s+from\s+['\"]([^'\"]+)['\"]",
            r"\brequire\(\s*['\"]([^'\"]+)['\"]\s*\)",
            r"\bimport\(\s*['\"]([^'\"]+)['\"]\s*\)"
        ]
    elif language == "Java":
        patterns = [r"\bimport\s+(?:static\s+)?([\w.]+)\s*;"]
    elif language == "Go":
        patterns = [r'\bimport\s+(?:\w+\s+)?["`]([^"`]+)["`]']
    elif language == "Rust":
        patterns = [r"\buse\s+([\w:]+)"]
    elif language == "PHP":
        patterns = [r"\buse\s+([\w\\]+)\s*;"]
    elif language == "Ruby":
        patterns = [r"\brequire(?:_relative)?\s+['\"]([^'\"]+)['\"]"]
    elif language == "C++":
        patterns = [r"^\s*#\s*include\s*[<\"]([^>\"]+)[>\"]"]
    elif language == "C":
        patterns = [r"^\s*#\s*include\s*[<\"]([^>\"]+)[>\"]"]
    elif language in {"Kotlin", "Scala"}:
        patterns = [r"\bimport\s+([\w.*]+)"]
    for pattern in patterns:
        for m in re.finditer(pattern, text, re.MULTILINE):
            imports.append((m.group(1), text.count("\n", 0, m.start()) + 1))
    return imports

def _resolve_import(root: Path, source_path: str, module: str, language: str):
    if not module:
        return None
    candidates = []
    clean = module.strip()
    if language == "Python":
        if clean.startswith("."):
            dots = len(clean) - len(clean.lstrip("."))
            base = posixpath.dirname(source_path)
            for _ in range(max(0, dots - 1)):
                base = posixpath.dirname(base)
            rest = clean[dots:].replace(".", "/")
            stem = posixpath.normpath(posixpath.join(base, rest))
        else:
            stem = clean.replace(".", "/")
        candidates.extend([stem + ".py", stem + "/__init__.py"])
    elif clean.startswith("."):
        stem = posixpath.normpath(posixpath.join(posixpath.dirname(source_path), clean))
        candidates.extend(stem + ext for ext in (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".vue", ".svelte"))
        candidates.extend(posixpath.join(stem, "index" + ext) for ext in (".ts", ".tsx", ".js", ".jsx"))
    else:
        return None
    for candidate in candidates:
        if (root / candidate).is_file():
            return candidate
    return None

def scan_repository(root: Path, repo_id: str):
    files = _walk_files(root)
    nodes, edges = [], []
    file_by_path = {}
    dirs = set()
    declarations_by_name = defaultdict(list)
    pending_imports, pending_calls, pending_inheritance = [], [], []
    stats = {"scanned_files": 0, "skipped_files": 0, "warnings": []}

    for path, rel in files:
        text = _read_text(path)
        if text is None:
            stats["skipped_files"] += 1
            continue
        stats["scanned_files"] += 1
        ext = path.suffix.lower()
        language = LANG_BY_EXT.get(ext, "Text")
        file_node = _node(
            repo_id, "File", rel, Path(rel).name, 1,
            max(1, len(text.splitlines())), language,
            extension=ext or "none", size_bytes=len(text.encode("utf-8")),
            preview=(next((line.strip() for line in text.splitlines() if line.strip()), "")[:180])
        )
        nodes.append(file_node)
        file_by_path[rel] = file_node

        parent = posixpath.dirname(rel)
        while parent and parent != ".":
            dirs.add(parent)
            parent = posixpath.dirname(parent)

        if language == "Python":
            pnodes, pedges, pimports, pcalls, pinherits = _python_file(repo_id, rel, text, file_node)
            nodes.extend(pnodes)
            edges.extend(pedges)
            pending_imports.extend((rel, module, line, language) for module, line in pimports)
            pending_calls.extend((rel, source, name, line) for source, name, line in pcalls)
            pending_inheritance.extend((rel, source, name, line) for source, name, line in pinherits)
            for n in pnodes:
                declarations_by_name[n["name"]].append(n)
        else:
            declarations = _generic_declarations(text, language)
            for kind, name, line, end_line in declarations:
                node = _node(repo_id, kind, rel, name, line, end_line, language, signature=name)
                nodes.append(node)
                edges.append({"source": file_node["id"], "target": node["id"], "type": "CONTAINS", "confidence": "medium"})
                declarations_by_name[name].append(node)
            for module, line in _extract_imports(text, language):
                pending_imports.append((rel, module, line, language))

    dir_nodes = {}
    for directory in sorted(dirs, key=lambda x: (x.count("/"), x)):
        dn = _node(repo_id, "Directory", directory, Path(directory).name, 0, 0, "Folder")
        nodes.append(dn)
        dir_nodes[directory] = dn
    root_node = _node(repo_id, "Repository", "", root.name, 0, 0, "Repository")
    nodes.append(root_node)

    # Build directory/file containment relationships, keeping all nodes connected.
    for directory, dn in dir_nodes.items():
        parent = posixpath.dirname(directory)
        parent_id = dir_nodes[parent]["id"] if parent in dir_nodes else root_node["id"]
        edges.append({"source": parent_id, "target": dn["id"], "type": "CONTAINS", "confidence": "high"})
    for rel, fn in file_by_path.items():
        parent = posixpath.dirname(rel)
        parent_id = dir_nodes[parent]["id"] if parent in dir_nodes else root_node["id"]
        edges.append({"source": parent_id, "target": fn["id"], "type": "CONTAINS", "confidence": "high"})

    # Resolve imports to repository files where possible; otherwise retain an explicit external node.
    external_nodes = {}
    for rel, module, line, language in pending_imports:
        target_path = _resolve_import(root, rel, module, language)
        if target_path and target_path in file_by_path:
            target = file_by_path[target_path]
            edges.append({"source": file_by_path[rel]["id"], "target": target["id"], "type": "IMPORTS", "confidence": "high"})
        else:
            key = f"{language}:{module}"
            if key not in external_nodes:
                external_nodes[key] = _node(repo_id, "External", key, module, 0, 0, language, external=True)
            edges.append({"source": file_by_path[rel]["id"], "target": external_nodes[key]["id"], "type": "IMPORTS", "confidence": "low"})
    nodes.extend(external_nodes.values())

    # Conservative name-based call and inheritance edges; confidence is marked as inferred.
    for rel, source, name, line in pending_calls:
        candidates = declarations_by_name.get(name, [])
        candidates = [n for n in candidates if n["id"] != source["id"]]
        if len(candidates) == 1:
            edges.append({"source": source["id"], "target": candidates[0]["id"], "type": "CALLS", "confidence": "medium"})
    for rel, source, name, line in pending_inheritance:
        candidates = [n for n in declarations_by_name.get(name, []) if n["type"] == "Class"]
        if len(candidates) == 1:
            edges.append({"source": source["id"], "target": candidates[0]["id"], "type": "INHERITS", "confidence": "medium"})

    # Deduplicate edges before persistence.
    unique = {}
    for edge in edges:
        if not edge.get("source") or not edge.get("target") or edge["source"] == edge["target"]:
            continue
        key = (edge["source"], edge["target"], edge["type"])
        unique[key] = edge
    edges = list(unique.values())
    stats["symbols"] = sum(1 for n in nodes if n["type"] not in {"Repository", "Directory", "File", "External"})
    stats["directories"] = len(dir_nodes)
    stats["relationships"] = len(edges)
    stats["nodes"] = len(nodes)
    if len(files) >= MAX_FILES:
        stats["warnings"].append(f"File scan stopped at safety limit ({MAX_FILES:,} files).")
    if stats["skipped_files"]:
        stats["warnings"].append(f"{stats['skipped_files']} files were skipped because they were binary, unreadable, or larger than {MAX_FILE_BYTES:,} bytes.")
    return nodes, edges, stats
