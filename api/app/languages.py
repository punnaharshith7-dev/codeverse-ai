"""Additional Tree-sitter grammars. Only explicit import paths are treated as edges."""

import posixpath as pp

import tree_sitter_cpp as cpp
import tree_sitter_java as java
import tree_sitter_python as python
from tree_sitter import Language, Parser

LANGUAGES = {
    "py": Language(python.language()),
    "java": Language(java.language()),
    "cpp": Language(cpp.language()),
}
EXTENSIONS = {
    ".py": "py",
    ".pyi": "py",
    ".java": "java",
    **{
        ext: "cpp"
        for ext in (".cpp", ".cc", ".cxx", ".h", ".hh", ".hpp", ".hxx", ".ipp")
    },
}


def language(path):
    return EXTENSIONS.get(pp.splitext(path)[1])


def text(node):
    return node.text.decode() if node and node.end_byte - node.start_byte <= 400 else ""


def plain(node):
    return text(
        node.child_by_field_name("name") if node.type == "aliased_import" else node
    )


def parse(path, source, branches, symbol_types):
    lang = language(path)
    root = Parser(LANGUAGES[lang]).parse(source.encode()).root_node
    complexity = 1
    symbols = []
    refs = []
    package = ""
    stack = [root]
    while stack:
        node = stack.pop()
        stack.extend(reversed(node.children))
        t = node.type
        if t in branches or t in (
            "conditional_expression",
            "except_clause",
            "switch_label",
            "case_clause",
            "enhanced_for_statement",
            "boolean_operator",
            "do_statement",
            "case_statement",
        ):
            complexity += 1
        if t in symbol_types or t in (
            "function_definition",
            "method_declaration",
            "interface_declaration",
            "class_definition",
            "class_specifier",
            "struct_specifier",
            "constructor_declaration",
            "record_declaration",
        ):
            name = node.child_by_field_name("name")
            if lang == "cpp" and not name:
                name = node.child_by_field_name("declarator")
                while name and name.child_by_field_name("declarator"):
                    name = name.child_by_field_name("declarator")
            if text(name) and len(symbols) < 100:
                symbols.append(dict(name=text(name), line=name.start_point.row + 1))
        line = node.start_point.row + 1
        if t == "import_statement":
            refs.extend(
                (plain(n), line, "") for n in node.children_by_field_name("name")
            )
        if t == "import_from_statement":
            base = text(node.child_by_field_name("module_name"))
            names = node.children_by_field_name("name")
            refs.extend((base, line, plain(n)) for n in names)
            if not names:
                refs.append((base, line, ""))
        if t == "package_declaration" and node.named_children:
            package = text(node.named_children[-1])
        if t == "import_declaration" and node.named_children:
            kind = (
                "static"
                if any(n.type == "static" for n in node.children)
                else "wildcard"
                if node.named_children[-1].type == "asterisk"
                else ""
            )
            refs.append((text(node.named_children[0]), line, kind))
        if t == "preproc_include":
            arg = text(node.child_by_field_name("path"))
            if arg.startswith(('"', "<")):
                refs.append((arg[1:-1], line, arg[0]))
    return dict(
        id=path,
        lang=lang,
        lines=len(source.splitlines()),
        complexity=complexity,
        syntaxError=root.has_error,
        symbols=symbols,
        package=package,
    ), refs


def resolve(path, spec, hint, files, java_classes):
    lang = language(path)
    if not spec:
        return []
    if lang == "java":
        if hint == "wildcard":
            return [
                v
                for k, v in java_classes.items()
                if k.rpartition(".")[0] == spec and v != path
            ]
        if hint == "static" and spec not in java_classes:
            spec = spec.rpartition(".")[0]
        while spec:
            if spec in java_classes:
                return [java_classes[spec]]
            spec = spec.rpartition(".")[0]
        return []
    if lang == "py":
        dots = len(spec) - len(spec.lstrip("."))
        stem = spec[dots:].replace(".", "/")
        parent = pp.dirname(path)
        for _ in range(max(0, dots - 1)):
            parent = pp.dirname(parent)
        for root in [parent] if dots else ["", "src", parent]:
            base = pp.normpath(pp.join(root, stem))
            choices = [pp.join(base, hint.replace(".", "/")), base] if hint else [base]
            for s in choices:
                for suffix in (".py", "/__init__.py", ".pyi", "/__init__.pyi"):
                    candidate = pp.normpath(s + suffix)
                    if candidate in files and not (candidate == path and hint):
                        return [candidate]
        return []
    for root in ([pp.dirname(path)] if hint == '"' else []) + ["", "include", "src"]:
        name = pp.normpath(pp.join(root, spec))
        if name in files and language(name) == "cpp":
            return [name]
    candidates = [f for f in files if language(f) == "cpp" and f.endswith("/" + spec)]
    return candidates if len(candidates) == 1 else []
