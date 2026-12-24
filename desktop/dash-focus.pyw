r"""Dash Focus timer: a borderless, always-on-top circle on the Windows desktop.

Double-click this file to run it once (Python 3 with tkinter and Pillow: py -m pip install pillow).
From then on it opens from the Start menu. The first run also registers the
dashfocus: link for this Windows user (HKCU\Software\Classes\dashfocus; delete that key to undo).
Only one circle runs at a time.
- Click the circle to start or pause.  Drag it to move it.  Right-click for the menu.
- It is the same timer as Today in Dash: sign in once (menu > Sign in, email code) and it syncs through
  Supabase like the phone and the browser.  It runs the subject that was last started in Dash.
- Dash saves the time.  After a stop here the circle keeps showing the session until Dash has saved it.

The timer state matches js/store.js: {date, secs, since, target, carry, ended, at, done}. `since`, `ended` and `at`
are "Jakarta seconds" (Unix time + 7 h, the same number toSecs() gives in the browser). A stop here adds
[start, seconds] to `parts`; Dash turns each one into an entry and drops the field.
"""
import ctypes
import json
import os
import sys
import threading
import time
import tkinter as tk
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
import winreg
from ctypes import wintypes
from tkinter import messagebox, simpledialog

from PIL import Image, ImageDraw, ImageFont

SITE = "https://krisnaananta77-ops.github.io/dash/"
SUPABASE_URL = "https://wqyrnwytqlturixalhcb.supabase.co"  # public, same as js/cloud-config.js
ANON_KEY = "sb_publishable_g-XYRzyINIil7LlFnYnBkg_8i5nfjDS"  # public; row level security guards the data
JAKARTA = 7 * 3600
POLL_SECS = 10

SIZE = 64  # diameter in screen points; scaled up for the display's DPI so it stays sharp
FILL = (12, 15, 20, 255)
RING_IDLE = (70, 76, 86, 255)
RING_RUN = (191, 230, 246, 255)
TEXT_IDLE = (138, 144, 153, 255)
TEXT_RUN = (255, 255, 255, 255)
FONTS = os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts")

HOME = os.path.join(os.environ.get("APPDATA", os.path.expanduser("~")), "DashFocus")
SESSION_FILE = os.path.join(HOME, "session.json")
POS_FILE = os.path.join(HOME, "position.json")
STATE_FILE = os.path.join(HOME, "timer.json")  # last known timer, so it survives a restart while offline


# ------------------------------------------------------------------ clock and timer state (mirrors js/store.js)

def now_secs():
    secs = int(time.time()) + JAKARTA
    return time.strftime("%Y-%m-%d", time.gmtime(secs)), secs


def fresh_state():
    return {"date": now_secs()[0], "secs": 0, "since": None}


def valid(st):
    return isinstance(st, dict) and isinstance(st.get("date"), str) and isinstance(st.get("secs"), (int, float))


def toggled(st):
    """Start or stop. Midnight needs nothing here: Dash cuts a session into days when it saves it."""
    now = now_secs()[1]
    at = max(now, int(st.get("at") or 0) + 1)
    since = st.get("since")
    if since is None:
        since = max(now, int(st.get("ended") or 0) + 1)
        return {**st, "since": since, "at": max(at, since)}
    parts = [*(st.get("parts") or []), [int(since), int(max(0, now - since))]][-150:]
    done = [*(st.get("done") or []), int(since)][-20:]
    return {**st, "since": None, "parts": parts, "done": done, "ended": max(int(st.get("ended") or 0), int(since)), "at": at}


def elapsed(st):
    since = st.get("since")
    kept = st["secs"] + sum(p[1] for p in st.get("parts") or [])
    return kept + (max(0, now_secs()[1] - since) if since is not None else 0)


def compact(total):
    total = max(0, int(total))
    h, m, s = total // 3600, total // 60 % 60, total % 60
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m:02d}:{s:02d}"


# ------------------------------------------------------------------ Supabase (auth + user_state.deep)

def read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def write_json(path, value):
    os.makedirs(HOME, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(value, f)


class Cloud:
    def __init__(self):
        self.session = read_json(SESSION_FILE)
        self.lock = threading.Lock()

    def signed_in(self):
        return bool(self.session and self.session.get("access_token"))

    def call(self, path, method="GET", body=None, auth=True, prefer=None):
        def send():
            headers = {"apikey": ANON_KEY, "Content-Type": "application/json"}
            if auth and self.session:
                headers["Authorization"] = "Bearer " + self.session["access_token"]
            if prefer:
                headers["Prefer"] = prefer
            data = json.dumps(body).encode() if body is not None else None
            req = urllib.request.Request(SUPABASE_URL + path, data=data, method=method, headers=headers)
            with urllib.request.urlopen(req, timeout=10) as res:
                raw = res.read()
                return json.loads(raw) if raw else None

        try:
            return send()
        except urllib.error.HTTPError as e:
            if e.code == 401 and auth and self.refresh():
                return send()
            raise

    def refresh(self):
        token = (self.session or {}).get("refresh_token")
        if not token:
            return False
        try:
            j = self.call("/auth/v1/token?grant_type=refresh_token", "POST", {"refresh_token": token}, auth=False)
        except (urllib.error.URLError, OSError):
            return False
        self.keep(j)
        return True

    def keep(self, j):
        self.session = {"access_token": j["access_token"], "refresh_token": j["refresh_token"],
                        "email": (j.get("user") or {}).get("email", "")}
        write_json(SESSION_FILE, self.session)

    def send_code(self, email):
        self.call("/auth/v1/otp", "POST", {"email": email, "create_user": True}, auth=False)

    def verify(self, email, answer):
        """answer is the 6-digit code, or the sign-in link from the email (copied, not opened)."""
        link = urllib.parse.urlparse(answer)
        token = urllib.parse.parse_qs(link.query).get("token", [""])[0]
        if token:
            kind = urllib.parse.parse_qs(link.query).get("type", ["magiclink"])[0]
            body = {"type": kind, "token_hash": token}
        else:
            body = {"type": "email", "email": email, "token": answer}
        self.keep(self.call("/auth/v1/verify", "POST", body, auth=False))

    def sign_out(self):
        self.session = None
        try:
            os.remove(SESSION_FILE)
        except OSError:
            pass

    def get_deep(self):
        rows = self.call("/rest/v1/user_state?select=deep") or []
        return rows[0].get("deep") if rows else None

    def put_deep(self, deep):
        # Upsert with only the deep column, so the planner column is left as it is.
        self.call("/rest/v1/user_state?on_conflict=user_id", "POST", {"deep": deep},
                  prefer="resolution=merge-duplicates,return=minimal")


# ------------------------------------------------------------------ drawing: antialiased circle on a per-pixel-alpha window

user32 = ctypes.windll.user32
gdi32 = ctypes.windll.gdi32


class BLENDFUNCTION(ctypes.Structure):
    _fields_ = [("BlendOp", ctypes.c_ubyte), ("BlendFlags", ctypes.c_ubyte),
                ("SourceConstantAlpha", ctypes.c_ubyte), ("AlphaFormat", ctypes.c_ubyte)]


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [("biSize", wintypes.DWORD), ("biWidth", wintypes.LONG), ("biHeight", wintypes.LONG),
                ("biPlanes", wintypes.WORD), ("biBitCount", wintypes.WORD), ("biCompression", wintypes.DWORD),
                ("biSizeImage", wintypes.DWORD), ("biXPelsPerMeter", wintypes.LONG), ("biYPelsPerMeter", wintypes.LONG),
                ("biClrUsed", wintypes.DWORD), ("biClrImportant", wintypes.DWORD)]


user32.GetDC.restype = wintypes.HDC
user32.GetDC.argtypes = [wintypes.HWND]
user32.ReleaseDC.argtypes = [wintypes.HWND, wintypes.HDC]
user32.GetAncestor.restype = wintypes.HWND
user32.GetAncestor.argtypes = [wintypes.HWND, wintypes.UINT]
user32.GetWindowLongPtrW.restype = ctypes.c_ssize_t
user32.GetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int]
user32.SetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_ssize_t]
user32.UpdateLayeredWindow.argtypes = [wintypes.HWND, wintypes.HDC, ctypes.c_void_p, ctypes.POINTER(wintypes.SIZE),
                                       wintypes.HDC, ctypes.POINTER(wintypes.POINT), wintypes.DWORD,
                                       ctypes.POINTER(BLENDFUNCTION), wintypes.DWORD]
gdi32.CreateCompatibleDC.restype = wintypes.HDC
gdi32.CreateCompatibleDC.argtypes = [wintypes.HDC]
gdi32.CreateDIBSection.restype = wintypes.HBITMAP
gdi32.CreateDIBSection.argtypes = [wintypes.HDC, ctypes.c_void_p, wintypes.UINT, ctypes.POINTER(ctypes.c_void_p),
                                   wintypes.HANDLE, wintypes.DWORD]
gdi32.SelectObject.restype = wintypes.HGDIOBJ
gdi32.SelectObject.argtypes = [wintypes.HDC, wintypes.HGDIOBJ]
gdi32.DeleteObject.argtypes = [wintypes.HGDIOBJ]
gdi32.DeleteDC.argtypes = [wintypes.HDC]


def dpi_scale():
    """Draw in real screen pixels (not blurred by Windows scaling) and return pixels per point."""
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except (AttributeError, OSError):
        pass
    try:
        return user32.GetDpiForSystem() / 96
    except AttributeError:
        return 1.0


def make_layered(hwnd):
    GWL_EXSTYLE, WS_EX_LAYERED, WS_EX_TOOLWINDOW = -20, 0x80000, 0x80
    style = user32.GetWindowLongPtrW(hwnd, GWL_EXSTYLE)
    user32.SetWindowLongPtrW(hwnd, GWL_EXSTYLE, style | WS_EX_LAYERED | WS_EX_TOOLWINDOW)


def blit(hwnd, img):
    """Show an RGBA image as the whole window, with its alpha (UpdateLayeredWindow)."""
    w, h = img.size
    data = img.convert("RGBa").tobytes("raw", "BGRa")  # premultiplied, as Windows wants it
    screen = user32.GetDC(None)
    mem = gdi32.CreateCompatibleDC(screen)
    header = BITMAPINFOHEADER(ctypes.sizeof(BITMAPINFOHEADER), w, -h, 1, 32, 0, 0, 0, 0, 0, 0)
    bits = ctypes.c_void_p()
    bmp = gdi32.CreateDIBSection(mem, ctypes.byref(header), 0, ctypes.byref(bits), None, 0)
    ctypes.memmove(bits, data, len(data))
    old = gdi32.SelectObject(mem, bmp)
    user32.UpdateLayeredWindow(hwnd, screen, None, ctypes.byref(wintypes.SIZE(w, h)), mem,
                               ctypes.byref(wintypes.POINT(0, 0)), 0, ctypes.byref(BLENDFUNCTION(0, 0, 255, 1)), 2)
    gdi32.SelectObject(mem, old)
    gdi32.DeleteObject(bmp)
    gdi32.DeleteDC(mem)
    user32.ReleaseDC(None, screen)


_fonts = {}


def font(name, size):
    key = (name, size)
    if key not in _fonts:
        try:
            _fonts[key] = ImageFont.truetype(os.path.join(FONTS, name), size)
        except OSError:
            _fonts[key] = ImageFont.truetype(os.path.join(FONTS, "segoeui.ttf"), size)
    return _fonts[key]


def render(px, scale, text, running, small=False):
    ss = 4  # draw the circle 4x bigger, then shrink: smooth edge
    big = Image.new("RGBA", (px * ss, px * ss), (0, 0, 0, 0))
    ring = max(1, round(1.25 * scale)) * ss
    inset = ss  # one pixel of room for the antialiased edge
    ImageDraw.Draw(big).ellipse((inset, inset, px * ss - inset - 1, px * ss - inset - 1), fill=FILL,
                                outline=RING_RUN if running else RING_IDLE, width=ring)
    img = big.resize((px, px), Image.LANCZOS)
    size = round(px * (0.15 if small else 0.2 if len(text) > 5 else 0.25))
    ImageDraw.Draw(img).text((px / 2, px / 2), text, font=font("segoeui.ttf" if small else "segoeuil.ttf", size),
                             fill=TEXT_RUN if running else TEXT_IDLE, anchor="mm")
    return img


# ------------------------------------------------------------------ the circle

class Circle:
    def __init__(self):
        self.cloud = Cloud()
        saved = read_json(STATE_FILE)
        box = saved if isinstance(saved, dict) and "state" in saved else {"state": saved}  # before v55: the bare state
        self.st = box["state"] if valid(box["state"]) else fresh_state()
        self.local_change = 0.0  # when this window last changed the timer; a pull right after it is ignored
        self.dirty = bool(box.get("dirty"))  # a click here has not reached the server yet; Dash settles the two states
        self.lock = threading.Lock()  # one push at a time, so an older one never lands last
        self.note = ""
        self.last_sync = 0.0  # when the server last answered

        self.scale = dpi_scale()
        self.px = round(SIZE * self.scale)
        self.root = root = tk.Tk()
        root.title("Dash Focus timer")
        root.overrideredirect(True)
        root.attributes("-topmost", True)
        x, y = self.start_position()
        root.geometry(f"{self.px}x{self.px}+{x}+{y}")
        root.update_idletasks()
        self.hwnd = user32.GetAncestor(root.winfo_id(), 2)  # GA_ROOT: the real top-level window
        make_layered(self.hwnd)

        root.bind("<ButtonPress-1>", self.press)
        root.bind("<B1-Motion>", self.drag)
        root.bind("<ButtonRelease-1>", self.release)
        root.bind("<Button-3>", self.menu)
        self.drag_from = None
        self.moved = False
        self.shown = None

        self.tick()
        self.pull_loop()

    # --- position
    def start_position(self):
        p = read_json(POS_FILE)
        sw, sh = self.root.winfo_screenwidth(), self.root.winfo_screenheight()
        if p and 0 <= p.get("x", -1) <= sw - self.px and 0 <= p.get("y", -1) <= sh - self.px:
            return p["x"], p["y"]
        return sw - self.px - round(24 * self.scale), round(24 * self.scale)

    def press(self, e):
        self.drag_from = (e.x_root - self.root.winfo_x(), e.y_root - self.root.winfo_y(), e.x_root, e.y_root)
        self.moved = False

    def drag(self, e):
        if not self.drag_from:
            return
        ox, oy, sx, sy = self.drag_from
        if abs(e.x_root - sx) + abs(e.y_root - sy) > 4:
            self.moved = True
        if self.moved:
            self.root.geometry(f"+{e.x_root - ox}+{e.y_root - oy}")

    def release(self, _e):
        if self.moved:
            write_json(POS_FILE, {"x": self.root.winfo_x(), "y": self.root.winfo_y()})
        else:
            self.toggle()
        self.drag_from = None

    # --- timer
    def toggle(self):
        st = toggled(self.st)
        self.st = st
        self.dirty = True
        self.local_change = time.time()
        self.keep()
        self.paint()
        self.push()

    def keep(self):
        """On disk too, with the unsent mark: a restart while offline loses nothing."""
        write_json(STATE_FILE, {"state": self.st, "dirty": self.dirty})

    def tick(self):
        self.paint()
        self.root.after(1000 - int(time.time() * 1000) % 1000 + 5, self.tick)

    def paint(self):
        running = self.st.get("since") is not None
        look = (self.note or compact(elapsed(self.st)), running, bool(self.note))
        if look != self.shown:  # redraw only when something visible changed
            self.shown = look
            blit(self.hwnd, render(self.px, self.scale, *look))

    # --- sync (network work runs off the UI thread)
    def push(self):
        if not self.cloud.signed_in():
            return
        threading.Thread(target=self._push, daemon=True).start()

    def _push(self):
        try:
            with self.lock:
                st = self.st  # the newest state, never changed in place
                self.cloud.put_deep(st)
            self.last_sync = time.time()
            self.root.after(0, self.pushed, st)
        except (urllib.error.URLError, OSError):
            self.root.after(0, self.set_note, "offline")

    def pushed(self, st):
        if self.st is st:
            self.dirty = False
            self.keep()
        self.set_note("")

    def sync(self):
        """Send a click that did not get through; otherwise hear from the server."""
        if self.dirty:
            self.push()
        else:
            threading.Thread(target=self._pull, daemon=True).start()

    def pull_loop(self):
        if self.cloud.signed_in():
            self.sync()
        self.root.after(POLL_SECS * 1000, self.pull_loop)

    def _pull(self):
        asked = time.time()
        try:
            deep = self.cloud.get_deep()
        except (urllib.error.URLError, OSError):
            self.root.after(0, self.set_note, "offline")
            return
        self.root.after(0, self.apply_remote, deep, asked)

    def apply_remote(self, deep, asked):
        self.last_sync = time.time()
        self.set_note("")
        # A click here after the pull started wins; the next pull brings the server back in step.
        if self.dirty or asked < self.local_change + 2 or not valid(deep):
            return
        self.st = deep
        self.keep()

    def set_note(self, note):
        self.note = note
        self.paint()

    # --- menu
    def menu(self, e):
        m = tk.Menu(self.root, tearoff=0)
        if self.cloud.signed_in():
            when = time.strftime("%H:%M", time.localtime(self.last_sync)) if self.last_sync else "not yet"
            m.add_command(label=f"Synced as {self.cloud.session.get('email', '')} · last {when}", state="disabled")
            m.add_command(label="Sync now", command=self.sync)
        else:
            m.add_command(label="Not synced: only this PC", state="disabled")
            m.add_command(label="Sign in to sync…", command=self.sign_in)
        m.add_separator()
        m.add_command(label="Open Dash", command=lambda: webbrowser.open(SITE))
        if self.cloud.signed_in():
            m.add_command(label="Sign out", command=self.sign_out)
        m.add_separator()
        m.add_command(label="Quit", command=self.root.destroy)
        m.tk_popup(e.x_root, e.y_root)

    def sign_in(self):
        email = simpledialog.askstring("Sign in", "Email you use in Dash:", parent=self.root)
        if not email:
            return
        sent = f"Email sent to {email.strip()}."
        try:
            self.cloud.send_code(email.strip())
        except urllib.error.HTTPError as err:
            if err.code != 429:
                messagebox.showerror("Sign in", f"Could not send the email: {err}", parent=self.root)
                return
            # Supabase sends only a few sign-in emails per hour. The newest link already received still works.
            sent = ("No new email: too many sign-in emails this hour (Supabase limit).\n"
                    "Use the newest unopened sign-in link you already got, or try again in about an hour.")
        except (urllib.error.URLError, OSError) as err:
            messagebox.showerror("Sign in", f"Could not send the email (offline?): {err}", parent=self.root)
            return
        code = simpledialog.askstring(
            "Sign in",
            f"{sent}\n\n"
            "Right-click the sign-in link in the email, choose Copy link,\n"
            "and paste it here (do not open it). A 6-digit code works too.",
            parent=self.root)
        if not code:
            return
        try:
            self.cloud.verify(email.strip(), code.strip())
        except (urllib.error.URLError, OSError) as err:
            messagebox.showerror("Sign in", f"That link or code did not work (a link works once, and only if it was not opened): {err}", parent=self.root)
            return
        self.local_change = 0
        self.dirty = self.st.get("since") is not None or elapsed(self.st) > 0  # time from before the sign-in goes along
        self.sync()

    def sign_out(self):
        self.cloud.sign_out()
        self.st = fresh_state()
        self.dirty = False
        self.keep()  # the next account must not get this timer


def quiet_python():
    """pythonw.exe next to this Python: runs the circle without a console window."""
    quiet = os.path.join(os.path.dirname(sys.executable), "pythonw.exe")
    return quiet if os.path.exists(quiet) else sys.executable


def register_link():
    """Let Dash's "Desktop timer" button (href="dashfocus:open") start this file."""
    command = f'"{quiet_python()}" "{os.path.abspath(__file__)}" "%1"'
    base = r"Software\Classes\dashfocus"
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, base) as k:
        winreg.SetValueEx(k, "", 0, winreg.REG_SZ, "URL:Dash Focus timer")
        winreg.SetValueEx(k, "URL Protocol", 0, winreg.REG_SZ, "")
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, base + r"\shell\open\command") as k:
        winreg.SetValueEx(k, "", 0, winreg.REG_SZ, command)


def add_start_menu():
    """"Dash Focus timer" in the Start menu (search it, or right-click it > Pin to taskbar). Made once."""
    folder = os.path.join(os.environ["APPDATA"], "Microsoft", "Windows", "Start Menu", "Programs")
    link = os.path.join(folder, "Dash Focus timer.lnk")
    if os.path.exists(link):
        return
    icon = os.path.join(HOME, "dash.ico")
    png = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icons", "icon-192.png")
    os.makedirs(HOME, exist_ok=True)
    Image.open(png).save(icon, sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
    q = lambda v: v.replace("'", "''")  # noqa: E731  PowerShell single-quoted string
    script = (f"$s = (New-Object -ComObject WScript.Shell).CreateShortcut('{q(link)}'); "
              f"$s.TargetPath = '{q(quiet_python())}'; $s.Arguments = '\"{q(os.path.abspath(__file__))}\"'; "
              f"$s.IconLocation = '{q(icon)}'; $s.Description = 'Dash Focus timer'; $s.Save()")
    import subprocess
    subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", script],
                   creationflags=subprocess.CREATE_NO_WINDOW, timeout=20, check=False)


if __name__ == "__main__":
    if sys.stderr is None:  # pythonw has no console: keep errors in a file instead of losing them
        os.makedirs(HOME, exist_ok=True)
        sys.stderr = open(os.path.join(HOME, "errors.log"), "a", encoding="utf-8", buffering=1)
    # One circle only: a second start (double-click or the Dash button) just ends.
    _mutex = ctypes.windll.kernel32.CreateMutexW(None, False, "DashFocusTimerCircle")
    if ctypes.windll.kernel32.GetLastError() == 183:  # ERROR_ALREADY_EXISTS
        sys.exit(0)
    for setup in (register_link, add_start_menu):
        try:
            setup()
        except Exception:  # a missing shortcut must never stop the timer
            pass
    Circle().root.mainloop()
