"""The tools offered to the model, and the gate every call goes through."""

from collections.abc import Awaitable, Callable, Mapping, Sequence

from .apps import App
from .input import Aborted, Desktop, key_code
from .safety import Guard
from .windows import NotSent

_MAX_TEXT = 2000
_MAX_KEYS = 4
_MAX_SCROLL = 10
_MAX_NAME = 100
_MAX_SCREEN = 40
# Seconds from an action until the screen shows its result.
SETTLE = {
    "move": 0.2,
    "scroll": 0.35,
    "type_text": 0.35,
    "click": 0.6,
    "drag": 0.6,
    "press_keys": 0.6,
    "open_app": 0.6,
    "switch_screen": 0.2,
}

_COORD = {"type": "integer", "minimum": 0, "maximum": 1000}
_COORDS_NOTE = "Coordinates are 0-1000 across the screen, origin at the top left."


def _declare(name: str, description: str, properties: dict, required: list[str]) -> dict:
    return {
        "name": name,
        "description": description,
        "behavior": "BLOCKING",
        "parameters": {"type": "object", "properties": properties, "required": required},
    }


DECLARATIONS: list[dict] = [
    _declare(
        "move", f"Move the mouse pointer. {_COORDS_NOTE}", {"x": _COORD, "y": _COORD}, ["x", "y"]
    ),
    _declare(
        "click",
        f"Click at a point. {_COORDS_NOTE}",
        {
            "target": {
                "type": "string",
                "description": (
                    "what you click and where it is, so that nothing else fits: 'the bin icon in "
                    "the row of notes.txt', 'the close button of the Files window'"
                ),
            },
            "effect": {
                "type": "string",
                "enum": ["send", "pay", "delete", "other"],
                "description": (
                    "what this one click does at once: send (a message, email, form or file to "
                    "others), pay (or buy, order, move money), delete (or discard or empty); other "
                    "for all else, such as opening, selecting or putting the cursor somewhere"
                ),
            },
            "x": _COORD,
            "y": _COORD,
            "button": {"type": "string", "enum": ["left", "right", "middle"]},
            "count": {
                "type": "integer",
                "minimum": 1,
                "maximum": 2,
                "description": "2 for a double click",
            },
            "control": {
                "type": "string",
                "enum": ["large_labelled", "icon", "other"],
                "description": (
                    "large_labelled only for a big button with its own words on it and no other "
                    "like it beside or in other rows; other if unsure"
                ),
            },
        },
        ["target", "effect", "x", "y"],
    ),
    _declare(
        "drag",
        f"Drag with the left button from one point to another. {_COORDS_NOTE}",
        {"x1": _COORD, "y1": _COORD, "x2": _COORD, "y2": _COORD},
        ["x1", "y1", "x2", "y2"],
    ),
    _declare(
        "scroll",
        f"Scroll at a point. {_COORDS_NOTE}",
        {
            "x": _COORD,
            "y": _COORD,
            "dy": {
                "type": "integer",
                "minimum": -_MAX_SCROLL,
                "maximum": _MAX_SCROLL,
                "description": "wheel steps; positive scrolls down",
            },
        },
        ["x", "y", "dy"],
    ),
    _declare(
        "type_text",
        (
            "Type text into the focused field by pasting it with ctrl+v; this overwrites the "
            "clipboard. Terminals need ctrl+shift+v afterwards, sent with press_keys."
        ),
        {"text": {"type": "string", "description": f"at most {_MAX_TEXT} characters"}},
        ["text"],
    ),
    _declare(
        "press_keys",
        (
            "Press keys together, for example ['ctrl', 'c'] or ['enter']. To open an application "
            "use open_app instead."
        ),
        {
            "keys": {
                "type": "array",
                "items": {"type": "string"},
                "minItems": 1,
                "maxItems": _MAX_KEYS,
            },
        },
        ["keys"],
    ),
    _declare(
        "open_app",
        (
            "Open an installed application by its name, or switch to its window if it is open "
            "already. Use this and never the app launcher. It takes only the name: no file, "
            "address, command or option."
        ),
        {
            "name": {
                "type": "string",
                "description": "as in the list of applications, for example 'Firefox'",
            }
        },
        ["name"],
    ),
]


def declarations(screens: Sequence[str]) -> list[dict]:
    """The tools; the last one only with several monitors, which are called so."""
    if not screens:
        return DECLARATIONS
    switch = _declare(
        "switch_screen",
        (
            "Look at another screen of the desktop and work there. The answer has its picture. It "
            "moves the pointer there and presses nothing."
        ),
        {"screen": {"type": "string", "enum": list(screens)}},
        ["screen"],
    )
    return [*DECLARATIONS, switch]


def _int(
    args: Mapping, name: str, low: int = 0, high: int = 1000, default: int | None = None
) -> int:
    value = args.get(name, default)
    if type(value) is not int or not low <= value <= high:  # bool is not accepted
        raise ValueError(f"{name} must be an integer from {low} to {high}")
    return value


def _click_args(args: Mapping) -> dict:
    button = args.get("button", "left")
    if button not in ("left", "right", "middle"):
        raise ValueError("button must be left, right or middle")
    return {
        "x": _int(args, "x"),
        "y": _int(args, "y"),
        "button": button,
        "count": _int(args, "count", 1, 2, default=1),
    }


def _text_args(args: Mapping) -> dict:
    text = args.get("text")
    if not isinstance(text, str) or not 0 < len(text) <= _MAX_TEXT:
        raise ValueError(f"text must be a string of 1 to {_MAX_TEXT} characters")
    text.encode()  # refuse lone surrogates before anything happens
    return {"text": text}


def _key_args(args: Mapping) -> dict:
    keys = args.get("keys")
    if (
        not isinstance(keys, (list, tuple))
        or not 0 < len(keys) <= _MAX_KEYS
        or not all(isinstance(key, str) for key in keys)
    ):
        raise ValueError(f"keys must be a list of 1 to {_MAX_KEYS} strings")
    return {"keys": list(keys)}


def _name_args(args: Mapping) -> dict:
    name = args.get("name")
    if (
        not isinstance(name, str)
        or not 0 < len(name) <= _MAX_NAME
        or not name.isprintable()
        or set(name) & {"/", "\\"}
    ):
        raise ValueError(f"name must be an application's name, of 1 to {_MAX_NAME} characters")
    return {"name": name}


def _screen_args(args: Mapping) -> dict:
    screen = args.get("screen")
    if not isinstance(screen, str) or not 0 < len(screen) <= _MAX_SCREEN:
        raise ValueError("screen must be the name of one of the screens")
    return {"screen": screen}


# Tool name -> (argument validator, Desktop method).
_TOOLS = {
    "move": (lambda a: {n: _int(a, n) for n in ("x", "y")}, "move"),
    "click": (_click_args, "click"),
    "drag": (lambda a: {n: _int(a, n) for n in ("x1", "y1", "x2", "y2")}, "drag"),
    "scroll": (
        lambda a: {
            "x": _int(a, "x"),
            "y": _int(a, "y"),
            "dy": _int(a, "dy", -_MAX_SCROLL, _MAX_SCROLL),
        },
        "scroll",
    ),
    "type_text": (_text_args, "type_text"),
    "press_keys": (_key_args, "press"),
    "open_app": (_name_args, "open_app"),
    "switch_screen": (_screen_args, "switch_screen"),
}


def checked(name: str, args: Mapping | None) -> dict | None:
    """The arguments as dispatch would use them, or None if it would refuse them."""
    try:
        return _TOOLS[name][0]({} if args is None else args)
    except Exception:  # noqa: BLE001 - as in dispatch
        return None


async def dispatch(
    name: str,
    args: Mapping | None,
    desktop: Desktop,
    guard: Guard,
    acted: Callable[[], None] = lambda: None,
    starting: Callable[[], None] = lambda: None,
    check: Callable[[], Awaitable[None]] | None = None,
    app: App | None = None,
) -> dict:
    """Run one model tool call and return the response to send back.

    `starting` is called once the call has passed every check, before any input,
    and `acted` once the whole input has been sent, before the settle. `check` is for the
    tools that send keys, see Desktop. `app` is what open_app opens: found and judged by the
    caller, which never leaves it to the name here. Raises NotSent if keys could not go where they should.
    """
    if not isinstance(name, str) or name not in _TOOLS:
        return {"error": f"unknown tool: {name!r}"}
    validate, method = _TOOLS[name]
    try:
        args = {} if args is None else args
        if not isinstance(args, Mapping):
            raise ValueError("arguments must be an object")  # noqa: TRY004 - the model sees this message
        kwargs = validate(args)
        if name == "press_keys":
            if reason := guard.check_keys(kwargs["keys"]):
                return {"error": reason}
            for key in kwargs["keys"]:
                key_code(key)
        if name == "open_app":
            if app is None:
                raise ValueError("no such application")
            kwargs = {"app": app}
        if reason := guard.check_action():
            return {"error": reason}
        generation = guard.generation

        def abort() -> bool:
            return guard.generation != generation or not guard.armed

        if check:
            kwargs["check"] = check
        starting()
        outcome = await getattr(desktop, method)(**kwargs, abort=abort)
        acted()
        await desktop.sleep(SETTLE[name])  # so the next frame shows the result
        if abort():
            raise Aborted
    except Aborted:
        return {"error": "stopped"}
    except NotSent:
        raise
    except Exception as exc:  # noqa: BLE001 - every failure goes back to the model
        return {"error": str(exc) or type(exc).__name__}
    return {"ok": True, **(outcome or {})}
