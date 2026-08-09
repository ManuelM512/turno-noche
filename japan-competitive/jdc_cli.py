#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Japanese Daily Challenge — prototipo CLI (nivel N4)
12 mini-juegos jugables desde la terminal. Sin dependencias externas.

  python jdc_cli.py

Nota: "Trazo Exacto" no está — depende de tocar trazos y no tiene
representación honesta en texto. Vive solo en la versión web.
"""
import sys, os, time, random, unicodedata

# ---------- consola: UTF-8 + colores ANSI ----------
try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stdin.reconfigure(encoding="utf-8")
except Exception:
    pass

IS_WIN = os.name == "nt"
if IS_WIN:
    try:  # habilita secuencias ANSI en la consola de Windows
        import ctypes
        k = ctypes.windll.kernel32
        k.SetConsoleMode(k.GetStdHandle(-11), 7)
    except Exception:
        pass
    import msvcrt

    def kbhit():
        return msvcrt.kbhit()

    def getch():
        ch = msvcrt.getwch()
        return ch
else:
    import select, tty, termios

    def kbhit():
        return select.select([sys.stdin], [], [], 0)[0] != []

    def getch():
        return sys.stdin.read(1)


class raw_mode:
    """Lectura tecla-a-tecla durante los juegos cronometrados.

    En POSIX la terminal arranca en modo canónico (stdin con buffer de línea
    y echo), así que getch() se bloquearía hasta el Enter. cbreak apaga ICANON
    y ECHO mientras dura el input con reloj, y después restaura todo.
    En Windows msvcrt ya lee sin buffer: no hace falta.
    """

    def __enter__(self):
        self.old = None
        if IS_WIN or not sys.stdin.isatty():
            return self
        try:
            self.fd = sys.stdin.fileno()
            self.old = termios.tcgetattr(self.fd)
            tty.setcbreak(self.fd)
        except Exception:
            self.old = None
        return self

    def __exit__(self, *exc):
        if self.old is not None:
            termios.tcsetattr(self.fd, termios.TCSADRAIN, self.old)
        return False


class C:
    R = "\033[0m"; B = "\033[1m"; DIM = "\033[2m"
    RED = "\033[91m"; GRN = "\033[92m"; YEL = "\033[93m"
    BLU = "\033[94m"; MAG = "\033[95m"; CYN = "\033[96m"; GRY = "\033[90m"


def cls():
    # ANSI: borra pantalla + manda el cursor al origen (sin invocar un shell)
    sys.stdout.write("\033[2J\033[H")
    sys.stdout.flush()


def width(s):
    """Ancho visual: los kanji/kana ocupan 2 columnas."""
    return sum(2 if unicodedata.east_asian_width(c) in "WF" else 1 for c in s)


def pad(s, w):
    return s + " " * max(0, w - width(s))


def rule(ch="─", n=54):
    return C.GRY + ch * n + C.R


def header(title, score):
    cls()
    print(C.B + C.CYN + "  🗾 " + title + C.R + C.GRY + f"   ·   sesión: " + C.R + C.YEL + C.B + str(score) + C.R)
    print(rule())


def enter(msg="\n  ↵ Enter para continuar..."):
    try:
        input(C.GRY + msg + C.R)
    except EOFError:
        pass


# ---------- input con temporizador ----------
def timed_choice(n, seconds):
    """Espera una tecla 1..n durante `seconds`. Devuelve (elección|None, tiempo)."""
    start = time.time()
    with raw_mode():
        while True:
            left = seconds - (time.time() - start)
            if left <= 0:
                sys.stdout.write("\r" + " " * 60 + "\r")
                sys.stdout.flush()
                return None, seconds
            filled = int(left / seconds * 20)
            sys.stdout.write(
                f"\r  ⏱ [{C.CYN}{'█'*filled}{C.GRY}{'·'*(20-filled)}{C.R}] {left:.1f}s  "
            )
            sys.stdout.flush()
            if kbhit():
                ch = getch()
                if ch.isdigit() and 1 <= int(ch) <= n:
                    sys.stdout.write("\r" + " " * 60 + "\r")
                    sys.stdout.flush()
                    return int(ch), time.time() - start
            time.sleep(0.02)


def timed_line(seconds, prompt="  > "):
    """Lee una línea (ASCII) con límite de tiempo. Devuelve texto|None."""
    buf = ""
    start = time.time()
    sys.stdout.write(prompt)
    sys.stdout.flush()
    with raw_mode():
        while True:
            left = seconds - (time.time() - start)
            if left <= 0:
                print()
                return None
            if kbhit():
                ch = getch()
                if ch in ("\r", "\n"):
                    print()
                    return buf
                elif ch in ("\b", "\x7f"):
                    if buf:
                        buf = buf[:-1]
                        sys.stdout.write("\b \b")
                        sys.stdout.flush()
                elif ch == "\x03":
                    raise KeyboardInterrupt
                elif ch.isprintable():
                    buf += ch
                    sys.stdout.write(ch)
                sys.stdout.flush()
            time.sleep(0.01)


def ask_num(lo, hi, prompt="  Tu respuesta: "):
    while True:
        try:
            v = input(C.CYN + prompt + C.R).strip()
        except EOFError:
            return lo
        if v.isdigit() and lo <= int(v) <= hi:
            return int(v)
        print(C.RED + f"  Ingresá un número entre {lo} y {hi}." + C.R)


def ask_nums(count, lo, hi, prompt):
    while True:
        try:
            raw = input(C.CYN + prompt + C.R).strip()
        except EOFError:
            return list(range(lo, lo + count))
        parts = raw.replace(",", " ").split()
        if len(parts) == count and all(p.isdigit() and lo <= int(p) <= hi for p in parts):
            nums = [int(p) for p in parts]
            if len(set(nums)) == count:
                return nums
        print(C.RED + f"  Ingresá {count} números distintos entre {lo} y {hi}." + C.R)


# ---------- romaji -> hiragana ----------
ROMA = {
    "kya":"きゃ","kyu":"きゅ","kyo":"きょ","sha":"しゃ","shu":"しゅ","sho":"しょ",
    "cha":"ちゃ","chu":"ちゅ","cho":"ちょ","nya":"にゃ","nyu":"にゅ","nyo":"にょ",
    "hya":"ひゃ","hyu":"ひゅ","hyo":"ひょ","mya":"みゃ","myu":"みゅ","myo":"みょ",
    "rya":"りゃ","ryu":"りゅ","ryo":"りょ","gya":"ぎゃ","gyu":"ぎゅ","gyo":"ぎょ",
    "bya":"びゃ","byu":"びゅ","byo":"びょ","pya":"ぴゃ","pyu":"ぴゅ","pyo":"ぴょ",
    "ja":"じゃ","ju":"じゅ","jo":"じょ",
    "shi":"し","chi":"ち","tsu":"つ",
    "ka":"か","ki":"き","ku":"く","ke":"け","ko":"こ",
    "sa":"さ","su":"す","se":"せ","so":"そ",
    "ta":"た","te":"て","to":"と",
    "na":"な","ni":"に","nu":"ぬ","ne":"ね","no":"の",
    "ha":"は","hi":"ひ","fu":"ふ","he":"へ","ho":"ほ",
    "ma":"ま","mi":"み","mu":"む","me":"め","mo":"も",
    "ya":"や","yu":"ゆ","yo":"よ",
    "ra":"ら","ri":"り","ru":"る","re":"れ","ro":"ろ",
    "wa":"わ","wo":"を",
    "ga":"が","gi":"ぎ","gu":"ぐ","ge":"げ","go":"ご",
    "za":"ざ","ji":"じ","zu":"ず","ze":"ぜ","zo":"ぞ",
    "da":"だ","di":"ぢ","du":"づ","de":"で","do":"ど",
    "ba":"ば","bi":"び","bu":"ぶ","be":"べ","bo":"ぼ",
    "pa":"ぱ","pi":"ぴ","pu":"ぷ","pe":"ぺ","po":"ぽ",
    "a":"あ","i":"い","u":"う","e":"え","o":"お","n":"ん",
}


def to_kana(s):
    """Convierte romaji a hiragana. Si ya viene en kana, lo devuelve tal cual."""
    if not s:
        return ""
    if any("぀" <= c <= "ゟ" for c in s):
        return s  # ya es hiragana
    s = s.lower().strip()
    out, i = "", 0
    while i < len(s):
        # "nn" es ん sólo si no arranca una sílaba na/ni/nu/ne/no/nya:
        # en "konnichiwa" la 2ª n pertenece a に, en "shinnbun" no.
        if (s[i] == "n" and i + 1 < len(s) and s[i + 1] == "n"
                and (i + 2 >= len(s) or s[i + 2] not in "aeiouy")):
            out += "ん"; i += 2; continue
        # consonante doble -> っ
        if (i + 1 < len(s) and s[i] == s[i + 1]
                and s[i].isalpha() and s[i] not in "aeioun"):
            out += "っ"; i += 1; continue
        for ln in (3, 2, 1):
            chunk = s[i:i + ln]
            if chunk in ROMA:
                out += ROMA[chunk]; i += ln; break
        else:
            out += s[i]; i += 1
    return out


# ============================================================
#  CONTENIDO N4  (idéntico a la versión web)
# ============================================================
KANA_PAIRS = [
    ("あ","a"),("い","i"),("う","u"),("え","e"),("お","o"),
    ("か","ka"),("き","ki"),("く","ku"),("け","ke"),("こ","ko"),
    ("さ","sa"),("し","shi"),("す","su"),("せ","se"),("そ","so"),
    ("た","ta"),("ち","chi"),("つ","tsu"),("て","te"),("と","to"),
    ("な","na"),("に","ni"),("ぬ","nu"),("ね","ne"),("の","no"),
    ("は","ha"),("ひ","hi"),("ふ","fu"),("へ","he"),("ほ","ho"),
    ("ま","ma"),("み","mi"),("む","mu"),("め","me"),("も","mo"),
    ("や","ya"),("ゆ","yu"),("よ","yo"),("ら","ra"),("り","ri"),
    ("る","ru"),("れ","re"),("ろ","ro"),("わ","wa"),("を","wo"),("ん","n"),
    ("ア","a"),("カ","ka"),("サ","sa"),("タ","ta"),("ナ","na"),
    ("ハ","ha"),("マ","ma"),("ラ","ra"),("キ","ki"),("シ","shi"),
    ("ツ","tsu"),("ネ","ne"),("ホ","ho"),("ミ","mi"),("ヨ","yo"),("ル","ru"),
]

RADAR = [
    ("明", ["Se relaciona con la luz", "Significa «brillante / claro»"], ["明","昨","時","晴"]),
    ("休", ["Se relaciona con el descanso", "Significa «descansar / vacaciones»"], ["休","体","村","林"]),
    ("好", ["Expresa una preferencia", "Significa «gustar / bueno»"], ["好","妹","字","姉"]),
    ("森", ["Un lugar lleno de árboles", "Significa «bosque»"], ["森","林","本","材"]),
    ("岩", ["Algo duro que hay en la montaña", "Significa «roca»"], ["岩","岸","石","炭"]),
]

PARES = [("時間","tiempo"),("天気","clima"),("元気","sano/energía"),("電車","tren"),
         ("会社","empresa"),("旅行","viaje"),("練習","práctica"),("質問","pregunta")]

SORTEO = [("Animales", ["犬","猫","鳥","魚"]),
          ("Colores",  ["赤","青","白","黒"]),
          ("Familia",  ["母","父","兄","姉"])]

CONEX = [("Con 電 (electricidad)", ["電車","電話","電気","電池"]),
         ("Con 学 (estudio)",      ["学校","学生","大学","数学"]),
         ("Con 気 (ánimo/aire)",   ["天気","元気","病気","気分"]),
         ("Con 手 (mano)",         ["手紙","上手","下手","選手"])]

LECTURA = [
    ("時間","じかん",["ときま","じま","じか"]),
    ("天気","てんき",["てんげ","あまき","てんぎ"]),
    ("電車","でんしゃ",["でんくるま","てんしゃ","でんちゃ"]),
    ("会社","かいしゃ",["あいしゃ","かいしゃく","えしゃ"]),
    ("学校","がっこう",["がくこう","がっこ","まなこう"]),
    ("先生","せんせい",["さきせい","せんじょう","せんなま"]),
    ("旅行","りょこう",["たびこう","りょぎょう","りょうこう"]),
    ("図書館","としょかん",["ずしょかん","とがきかん","としょけん"]),
]

FALTANTE = [
    ("私は毎朝 ＿＿ を飲みます。","コーヒー",["走る","高い","ゆっくり"]),
    ("明日は雨が ＿＿ でしょう。","降る",["食べる","見る","話す"]),
    ("図書館では ＿＿ にしてください。","静か",["うるさい","元気","便利"]),
    ("この漢字の ＿＿ を教えてください。","読み方",["食べ方","行き方","作り方"]),
    ("週末に友達と映画を ＿＿ 。","見ました",["飲みました","聞きました","会いました"]),
    ("日本語が ＿＿ なりました。","上手に",["高く","忙しく","静かに"]),
]

PART = [("私 ＿ 学生です。","は"), ("机の上 ＿ 本があります。","に"),
        ("日本語 ＿ 勉強しています。","を"), ("友達 ＿ 映画を見ました。","と"),
        ("これは私 ＿ かばんです。","の"), ("図書館 ＿ 勉強します。","で"),
        ("駅 ＿ 行きます。","へ"), ("犬 ＿ 好きです。","が")]
PARTS = ["は","が","を","に","で","と","の","へ"]

DESORDEN = [
    (["私","は","日本語","を","勉強","します"], "私は日本語を勉強します"),
    (["きのう","友達","と","映画","を","見ました"], "きのう友達と映画を見ました"),
    (["この","レストラン","の","料理","は","おいしい","です"], "このレストランの料理はおいしいです"),
]

VERBOS = [("食べる","て-form","たべて"), ("飲む","ない-form (negativo)","のまない"),
          ("行く","た-form (pasado)","いった"), ("話す","て-form","はなして"),
          ("待つ","ない-form (negativo)","またない"), ("見る","て-form","みて"),
          ("買う","た-form (pasado)","かった"), ("する","て-form","して")]

KURODLE = {
    "answer": "海",
    "candidates": ["海","湖","川","池","洋","港","泳","波","酒"],
    "hints": [
        "Significado: gran masa de agua salada",
        "Nivel: JLPT N4",
        "Lectura on: カイ",
        "Se asocia con la playa y los barcos",
        "Lectura kun: うみ",
    ],
}


# ============================================================
#  UTILIDADES DE JUEGO
# ============================================================
def show_options(opts, cols=1):
    for i, o in enumerate(opts, 1):
        print(f"    {C.B}{C.CYN}{i}{C.R}) {o}")


def verdict(ok, right=None, pts=0):
    if ok:
        print(f"\n  {C.GRN}{C.B}✔ ¡Correcto!  +{pts}{C.R}")
    else:
        extra = f"  Era: {C.B}{right}{C.R}" if right is not None else ""
        print(f"\n  {C.RED}{C.B}✘ Incorrecto.{C.R}{extra}")
    time.sleep(0.9)


def mc_round(title, sess, question, big, opts, correct, seconds=None):
    """Ronda de opción múltiple. Devuelve (ok, segundos_usados)."""
    header(title, sess)
    print(f"\n  {C.GRY}{question}{C.R}\n")
    print(f"    {C.B}{C.MAG}{big}{C.R}\n")
    show_options(opts)
    print()
    if seconds:
        pick, dt = timed_choice(len(opts), seconds)
        if pick is None:
            print(f"\n  {C.RED}⏱ ¡Tiempo!{C.R}  Era: {C.B}{correct}{C.R}")
            time.sleep(0.9)
            return False, seconds
    else:
        t0 = time.time()
        pick = ask_num(1, len(opts))
        dt = time.time() - t0
    return opts[pick - 1] == correct, dt


# ============================================================
#  LOS 12 JUEGOS
# ============================================================
def g_kana(sess):
    """⚡ Kana Rayo"""
    rounds = random.sample(KANA_PAIRS, 12)
    romajis = list({r for _, r in KANA_PAIRS})
    score, streak = 0, 0
    for n, (kana, ans) in enumerate(rounds, 1):
        opts = random.sample([r for r in romajis if r != ans], 3) + [ans]
        random.shuffle(opts)
        header("Kana Rayo", sess + max(0, score))
        print(f"\n  {C.GRY}Ronda {n}/12   🔥 racha {streak}{C.R}\n")
        print(f"        {C.B}{C.MAG}【 {kana} 】{C.R}\n")
        show_options(opts)
        print()
        pick, dt = timed_choice(4, 1.5)
        if pick and opts[pick - 1] == ans:
            pts = 15 if dt < 0.7 else 10
            score += pts; streak += 1
            print(f"\n  {C.GRN}✔ +{pts}{C.R}  {C.GRY}({dt:.2f}s){C.R}")
        else:
            score -= 3; streak = 0
            why = "⏱ tiempo" if pick is None else "✘"
            print(f"\n  {C.RED}{why}  −3{C.R}   era {C.B}{ans}{C.R}")
        time.sleep(0.65)
    return max(0, score), 12 * 15, "Reflejos de kana ⚡"


def g_radar(sess):
    """📡 Radical Radar"""
    total = 0
    for n, (kanji, hints, opts) in enumerate(RADAR, 1):
        shown = 1
        while True:
            header("Radical Radar", sess + total)
            print(f"\n  {C.GRY}Kanji {n}/{len(RADAR)}   ·   {shown}/{len(hints)} pistas{C.R}\n")
            for i, h in enumerate(hints):
                if i < shown:
                    print(f"    {C.CYN}🔎 Pista {i+1}:{C.R} {h}")
                else:
                    print(f"    {C.GRY}🔒 pista bloqueada{C.R}")
            print()
            shuf = random.sample(opts, len(opts))
            show_options(shuf)
            if shown < len(hints):
                print(f"    {C.GRY}p{C.R}) revelar otra pista (−puntos)")
            print()
            raw = input(C.CYN + "  Tu respuesta (1-4, o p): " + C.R).strip().lower()
            if raw == "p" and shown < len(hints):
                shown += 1
                continue
            if raw.isdigit() and 1 <= int(raw) <= 4:
                ok = shuf[int(raw) - 1] == kanji
                pts = [200, 100][shown - 1] if ok else 0
                total += pts
                verdict(ok, kanji, pts)
                break
    return total, len(RADAR) * 200, "Radar afinado 📡"


def g_par(sess):
    """🃏 Par Perfecto"""
    cards = []
    for i, (jp, es) in enumerate(PARES):
        cards += [(i, jp), (i, es)]
    random.shuffle(cards)
    found, tries, score = set(), 0, 800
    while len(found) < len(PARES):
        header("Par Perfecto", sess + score)
        print(f"\n  {C.GRY}Pares: {len(found)}/8   ·   Intentos: {tries}   ·   Puntos: {score}{C.R}\n")
        for r in range(4):
            row = ""
            for c in range(4):
                idx = r * 4 + c
                pid, txt = cards[idx]
                if pid in found:
                    row += C.GRN + pad(txt, 16) + C.R
                else:
                    row += C.GRY + pad(f"[{idx+1:2}] ???", 16) + C.R
            print("   " + row)
        print()
        avail = [i + 1 for i, (pid, _) in enumerate(cards) if pid not in found]
        a, b = ask_nums(2, 1, 16, "  Destapá dos cartas (ej: 3 11): ")
        if a not in avail or b not in avail:
            print(C.RED + "  Esas cartas ya están resueltas." + C.R); time.sleep(0.8); continue
        pa, ta = cards[a - 1]
        pb, tb = cards[b - 1]
        print(f"\n    {C.CYN}{ta}{C.R}   ·   {C.CYN}{tb}{C.R}")
        tries += 1
        if pa == pb:
            found.add(pa)
            print(f"  {C.GRN}{C.B}✔ ¡Par!{C.R}")
        else:
            score = max(100, score - 20)
            print(f"  {C.RED}✘ No coinciden (−20){C.R}")
        time.sleep(1.1)
    score = max(100, 800 - (tries - 8) * 40)
    return score, 800, f"Resuelto en {tries} intentos"


def g_shiritori(sess):
    """🔗 Shiritori Relámpago"""
    SMALL = {"ゃ":"や","ゅ":"ゆ","ょ":"よ","っ":"つ","ぁ":"あ","ぃ":"い","ぅ":"う","ぇ":"え","ぉ":"お"}
    used = {"さくら"}
    chain, score = 1, 0
    last_word, last = "さくら", "ら"
    while True:
        header("Shiritori Relámpago", sess + score)
        print(f"\n  {C.GRY}Cadena: {C.R}{C.B}{chain}{C.R}   {C.GRY}·  5 segundos por palabra{C.R}\n")
        print(f"    Última palabra:  {C.B}{C.MAG}{last_word}{C.R}")
        print(f"    Empezá con:      {C.B}{C.CYN}{last}{C.R}\n")
        print(f"  {C.GRY}(escribí en romaji, ej. 'ramen' → らめん){C.R}")
        raw = timed_line(5.0)
        if raw is None:
            return score, 200, f"Se acabó el tiempo ⏱  ·  cadena de {chain}"
        w = to_kana(raw.strip())
        if len(w) < 2 or not all("぀" <= c <= "ゟ" or c == "ー" for c in w):
            print(C.RED + f"  '{w}' no es hiragana válido (mín. 2 kana)." + C.R); time.sleep(1.2); continue
        if w[0] != last:
            print(C.RED + f"  {w} no empieza con {last}." + C.R); time.sleep(1.2); continue
        if w in used:
            print(C.RED + f"  {w} ya la usaste." + C.R); time.sleep(1.2); continue
        used.add(w)
        if w[-1] == "ん":
            print(C.RED + C.B + f"  {w} termina en ん 💀" + C.R); time.sleep(1.2)
            return score, 200, f"Terminó en ん 💀  ·  cadena de {chain}"
        chain += 1; score += 10
        last_word = w
        c = w[-2] if w[-1] == "ー" and len(w) > 1 else w[-1]
        last = SMALL.get(c, c)
        print(C.GRN + f"  ✔ {w}  (+10)" + C.R); time.sleep(0.7)


def _connections(sess, title, groups, base):
    words = [(w, name) for name, ws in groups for w in ws]
    random.shuffle(words)
    solved, score, mistakes = [], base, 0
    per_row = 4
    while len(solved) < len(groups):
        header(title, sess + score)
        print(f"\n  {C.GRY}Grupos: {len(solved)}/{len(groups)}   ·   Puntos: {score}{C.R}\n")
        for name, ws in solved:
            print(f"    {C.GRN}{C.B}✔ {name}{C.R}  {C.GRY}{' · '.join(ws)}{C.R}")
        if solved:
            print()
        for i in range(0, len(words), per_row):
            row = ""
            for j, (w, _) in enumerate(words[i:i + per_row], start=i + 1):
                row += pad(f"{C.CYN}{j:2}{C.R}) {w}", 16)
            print("   " + row)
        print()
        picks = ask_nums(4, 1, len(words), "  Elegí 4 del mismo grupo (ej: 1 4 7 9): ")
        names = [words[p - 1][1] for p in picks]
        if len(set(names)) == 1:
            gname = names[0]
            ws = dict(groups)[gname]
            solved.append((gname, ws))
            chosen = {words[p - 1][0] for p in picks}
            words = [x for x in words if x[0] not in chosen]
            print(f"\n  {C.GRN}{C.B}✔ ¡{gname}!{C.R}")
        else:
            mistakes += 1
            score = max(0, score - 50)
            print(f"\n  {C.RED}{C.B}✘ No comparten categoría (−50){C.R}")
        time.sleep(1.1)
    return score, base, f"{mistakes} error(es)"


def g_sorteo(sess):
    """🗂️ Sorteo Semántico"""
    return _connections(sess, "Sorteo Semántico", SORTEO, 300)


def g_conex(sess):
    """🀄 Conexiones Kanji"""
    return _connections(sess, "Conexiones Kanji", CONEX, 400)


def g_lectura(sess):
    """🔤 Lectura Rusa"""
    score, streak = 0, 0
    st = random.sample(LECTURA, 8)
    for n, (kanji, right, wrong) in enumerate(st, 1):
        opts = wrong + [right]
        random.shuffle(opts)
        ok, _ = mc_round("Lectura Rusa", sess + score, f"Lectura {n}/8   ·   racha {streak}",
                         kanji, opts, right)
        if ok:
            streak += 1
            pts = 12 if streak % 3 == 0 else 10
            score += pts
            verdict(True, pts=pts)
        else:
            streak = 0
            verdict(False, right)
    return score, 120, "Lecturas on/kun ✔"


def g_faltante(sess):
    """🧩 Palabra Faltante"""
    score = 0
    st = random.sample(FALTANTE, 6)
    for n, (sent, right, wrong) in enumerate(st, 1):
        opts = wrong + [right]
        random.shuffle(opts)
        shown = sent.replace("＿＿", f"{C.CYN}＿＿{C.MAG}")
        ok, dt = mc_round("Palabra Faltante", sess + score, f"Frase {n}/6", shown, opts, right)
        pts = 0
        if ok:
            pts = 20 if dt < 5 else 15
            score += pts
        verdict(ok, right, pts)
    return score, 6 * 20, "Contexto captado 🧩"


def g_particula(sess):
    """🔀 Partícula Perdida"""
    score, streak = 0, 0
    st = random.sample(PART, 8)
    for n, (sent, right) in enumerate(st, 1):
        opts = random.sample([p for p in PARTS if p != right], 3) + [right]
        random.shuffle(opts)
        shown = sent.replace("＿", f"{C.CYN}＿{C.MAG}")
        ok, _ = mc_round("Partícula Perdida", sess + score,
                         f"Frase {n}/8   ·   racha {streak}", shown, opts, right)
        pts = 0
        if ok:
            streak += 1
            pts = 10 + (streak - 1) * 2
            score += pts
        else:
            streak = 0
        verdict(ok, right, pts)
    return score, 8 * 18, "Partículas afiladas 🔀"


def g_desorden(sess):
    """🧵 Frase Desordenada"""
    total = 0
    for n, (words, target) in enumerate(DESORDEN, 1):
        pool = random.sample(words, len(words))
        moves = 0
        while True:
            header("Frase Desordenada", sess + total)
            print(f"\n  {C.GRY}Frase {n}/{len(DESORDEN)}   ·   intentos: {moves}{C.R}\n")
            row = ""
            for i, w in enumerate(pool, 1):
                row += pad(f"{C.CYN}{i}{C.R}) {w}", 16)
                if i % 4 == 0:
                    print("   " + row); row = ""
            if row:
                print("   " + row)
            print(f"\n  {C.GRY}Escribí el orden correcto (ej: 3 1 4 2 ...){C.R}\n")
            order = ask_nums(len(pool), 1, len(pool), "  Orden: ")
            built = "".join(pool[i - 1] for i in order)
            moves += 1
            if built == target:
                pts = max(10, 100 - (moves - 1) * 15)
                total += pts
                print(f"\n  {C.GRN}{C.B}✔ {built}   +{pts}{C.R}")
                time.sleep(1.3)
                break
            else:
                print(f"\n  {C.RED}✘ {built}{C.R}\n  {C.GRY}No es correcto, reordená.{C.R}")
                time.sleep(1.5)
    return total, len(DESORDEN) * 100, "Sintaxis ordenada 🧵"


def g_verbos(sess):
    """⚒️ Forja de Verbos"""
    score = 0
    st = random.sample(VERBOS, 8)
    for n, (verb, form, right) in enumerate(st, 1):
        header("Forja de Verbos", sess + score)
        print(f"\n  {C.GRY}Verbo {n}/8{C.R}\n")
        print(f"      {C.B}{C.MAG}{verb}{C.R}")
        print(f"      {C.CYN}→ {form}{C.R}\n")
        print(f"  {C.GRY}(escribí en romaji, ej. 'tabete' → たべて){C.R}")
        try:
            raw = input(C.CYN + "  > " + C.R).strip()
        except EOFError:
            raw = ""
        got = to_kana(raw)
        ok = got == right
        if ok:
            score += 20
            print(f"\n  {C.GRN}{C.B}✔ {got}   +20{C.R}")
        else:
            print(f"\n  {C.RED}✘ {got or '(vacío)'}{C.R}   Era: {C.B}{right}{C.R}")
        time.sleep(1.2)
    return score, 8 * 20, "Conjugaciones forjadas ⚒️"


def g_kurodle(sess):
    """🟩 Kanji Kurodle"""
    ans = KURODLE["answer"]
    cands = list(KURODLE["candidates"])
    hints = KURODLE["hints"]
    dead = set()
    points = [200, 160, 120, 90, 70, 50]
    for attempt in range(6):
        header("Kanji Kurodle", sess)
        print(f"\n  {C.GRY}Intento {attempt+1}/6   ·   {6-attempt} restantes{C.R}\n")
        for i, h in enumerate(hints[:attempt + 1]):
            print(f"    {C.CYN}🔎 Pista {i+1}:{C.R} {h}")
        print(f"\n  {C.GRY}Elegí el kanji:{C.R}\n")
        row = ""
        for i, k in enumerate(cands, 1):
            cell = f"{C.GRY}{i}) {k} ✘{C.R}" if i in dead else f"{C.CYN}{i}{C.R}) {C.B}{k}{C.R}"
            row += pad(cell, 14)
            if i % 3 == 0:
                print("   " + row); row = ""
        print()
        pick = ask_num(1, len(cands))
        if pick in dead:
            print(C.RED + "  Ese ya lo descartaste." + C.R); time.sleep(0.9); continue
        if cands[pick - 1] == ans:
            pts = points[attempt]
            print(f"\n  {C.GRN}{C.B}✔ ¡{ans}「うみ」!  +{pts}{C.R}")
            time.sleep(1.2)
            return pts, 200, f"¡{ans}「うみ」! en {attempt+1} intento(s)"
        dead.add(pick)
        print(f"\n  {C.RED}✘ No es {cands[pick-1]}{C.R}")
        time.sleep(0.9)
    return 0, 200, f"Era {ans}「うみ」"


# ============================================================
#  MENÚ
# ============================================================
GAMES = [
    ("⚡", "Kana Rayo",           "Escritura",  "1.5s para elegir el sonido de la kana",     g_kana),
    ("📡", "Radical Radar",       "Escritura",  "Pistas de significado: adiviná el kanji",   g_radar),
    ("🃏", "Par Perfecto",        "Vocabulario","Memory: palabra ↔ significado",             g_par),
    ("🔗", "Shiritori Relámpago", "Vocabulario","Cadena de palabras, 5s cada una",           g_shiritori),
    ("🗂️", "Sorteo Semántico",    "Vocabulario","12 palabras, 3 categorías ocultas",         g_sorteo),
    ("🔤", "Lectura Rusa",        "Vocabulario","La lectura correcta del compuesto",         g_lectura),
    ("🧩", "Palabra Faltante",    "Vocabulario","Completá la frase",                         g_faltante),
    ("🔀", "Partícula Perdida",   "Gramática",  "La partícula correcta",                     g_particula),
    ("🧵", "Frase Desordenada",   "Gramática",  "Ordená las palabras",                       g_desorden),
    ("⚒️", "Forja de Verbos",     "Gramática",  "Dá la conjugación pedida",                  g_verbos),
    ("🟩", "Kanji Kurodle",       "Mixto",      "El kanji del día, 6 intentos",              g_kurodle),
    ("🀄", "Conexiones Kanji",    "Mixto",      "16 palabras, 4 grupos",                     g_conex),
]


def result_screen(sess, name, emoji, score, maxi, line):
    stars = "☆☆☆"
    if maxi:
        p = score / maxi
        stars = "★★★" if p >= 0.85 else "★★☆" if p >= 0.5 else "★☆☆" if p > 0 else "☆☆☆"
    header("Resultado", sess)
    print(f"\n\n        {emoji}  {C.B}{name}{C.R}\n")
    print(f"           {C.YEL}{C.B}+{score}{C.R}   {C.YEL}{stars}{C.R}\n")
    print(f"        {C.GRY}{line}{C.R}\n")
    print(rule())
    enter()


def main():
    session, best = 0, {}
    while True:
        cls()
        print()
        print(C.B + C.CYN + "   🗾  JAPANESE DAILY CHALLENGE" + C.R + C.GRY + "   —  prototipo CLI · N4" + C.R)
        print()
        print(f"   {C.GRY}Score de sesión:{C.R} {C.YEL}{C.B}{session}{C.R}")
        print(rule())
        cat = None
        for i, (emoji, name, c, desc, _) in enumerate(GAMES, 1):
            if c != cat:
                cat = c
                print(f"\n  {C.MAG}{C.B}{cat.upper()}{C.R}")
            mark = f" {C.GRN}✓{C.R}" if name in best else "  "
            b = f"  {C.GRY}(mejor: {best[name]}){C.R}" if name in best else ""
            print(f"   {C.CYN}{C.B}{i:2}{C.R}){mark}{emoji}  {pad(name, 22)}{C.GRY}{desc}{C.R}{b}")
        print()
        print(rule())
        print(f"   {C.CYN}{C.B} q{C.R})   salir")
        print()
        try:
            raw = input(C.CYN + "  Elegí un juego: " + C.R).strip().lower()
        except (EOFError, KeyboardInterrupt):
            break
        if raw in ("q", "quit", "exit"):
            break
        if not (raw.isdigit() and 1 <= int(raw) <= len(GAMES)):
            continue
        emoji, name, _, _, fn = GAMES[int(raw) - 1]
        try:
            score, maxi, line = fn(session)
        except KeyboardInterrupt:
            continue
        score = max(0, int(score))
        session += score
        best[name] = max(best.get(name, 0), score)
        result_screen(session, name, emoji, score, maxi, line)

    cls()
    print(f"\n  {C.B}またね！{C.R}  Score final de sesión: {C.YEL}{C.B}{session}{C.R}\n")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n\n  Interrumpido. またね！\n")
