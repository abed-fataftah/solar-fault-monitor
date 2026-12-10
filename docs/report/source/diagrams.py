"""Draws the report's diagrams as PNG files (English labels)."""
import sys
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

OUT = sys.argv[1]
plt.rcParams["font.family"] = "DejaVu Sans"

C_BOARD = "#dbeafe"
C_SENSOR = "#dcfce7"
C_OUT = "#fef3c7"
C_NET = "#ede9fe"
C_POWER = "#fee2e2"
C_GRAY = "#f1f5f9"


def box(ax, x, y, w, h, text, color, fs=10, bold=False):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.02,rounding_size=0.12",
                                fc=color, ec="#334155", lw=1.4))
    ax.text(x + w / 2, y + h / 2, text, ha="center", va="center", fontsize=fs,
            fontweight="bold" if bold else "normal", wrap=True)


def arrow(ax, x1, y1, x2, y2, text=None, color="#334155", both=False, fs=8, off=(0, 0.12)):
    ax.annotate("", xy=(x2, y2), xytext=(x1, y1),
                arrowprops=dict(arrowstyle="<|-|>" if both else "-|>", color=color, lw=1.5))
    if text:
        ax.text((x1 + x2) / 2 + off[0], (y1 + y2) / 2 + off[1], text, ha="center", va="bottom",
                fontsize=fs, color=color)


def canvas(w, h):
    fig, ax = plt.subplots(figsize=(w, h), dpi=200)
    ax.set_xlim(0, w)
    ax.set_ylim(0, h)
    ax.axis("off")
    return fig, ax


def save(fig, name):
    fig.savefig(f"{OUT}/{name}.png", bbox_inches="tight", facecolor="white")
    plt.close(fig)


# 1. Block diagram -----------------------------------------------------------
fig, ax = canvas(12, 7)
box(ax, 0.2, 5.6, 2.4, 1.0, "Solar panel\n30 W", C_POWER, bold=True)
box(ax, 0.2, 4.1, 2.4, 1.0, "Charge controller\n+ 12 V battery + load", C_POWER)
sensors = ["LM35\ntemperature", "Voltage module\n0-25 V", "ACS712\ncurrent", "LDR module\nlight", "Potentiometer\n(dust)"]
for i, s in enumerate(sensors):
    box(ax, 3.3, 5.9 - i * 1.2, 2.0, 0.95, s, C_SENSOR, fs=9)
    arrow(ax, 5.3, 6.37 - i * 1.2, 6.0, 4.2)
box(ax, 0.2, 0.1, 2.4, 1.0, "Demo button\n(pin 6)", C_GRAY, fs=9)
ax.plot([2.6, 5.45, 5.45], [0.6, 0.6, 3.1], color="#334155", lw=1.5)
arrow(ax, 5.45, 3.1, 6.0, 3.1)
arrow(ax, 1.4, 5.6, 1.4, 5.1)
arrow(ax, 2.6, 6.1, 3.3, 6.37, "panel side", fs=7)
box(ax, 6.0, 2.9, 2.2, 1.8, "Arduino Uno\n\nreads sensors\ndecides faults", C_BOARD, bold=True)
outs = ["LCD 16x2", "Fault LED", "Buzzer"]
box(ax, 5.6, 0.2, 0.95, 0.8, "LCD\n16x2", C_OUT, fs=8)
box(ax, 6.65, 0.2, 0.95, 0.8, "Fault\nLED", C_OUT, fs=8)
box(ax, 7.7, 0.2, 0.95, 0.8, "Buzzer", C_OUT, fs=8)
for xx in (6.07, 7.12, 8.17):
    arrow(ax, 7.1, 2.9, xx, 1.0)
box(ax, 9.2, 2.9, 2.2, 1.8, "ESP32\n\nWiFi + HTTPS", C_BOARD, bold=True)
arrow(ax, 8.2, 4.1, 9.2, 4.1, "serial R line\n9600 baud", fs=7)
arrow(ax, 9.2, 3.4, 8.2, 3.4, "L line (limits)", fs=7, off=(0, -0.35))
box(ax, 9.2, 5.4, 2.2, 1.1, "Online server\n+ database", C_NET, bold=True)
arrow(ax, 10.3, 4.7, 10.3, 5.4, "HTTPS POST", fs=7, off=(0.75, -0.1))
box(ax, 9.2, 0.6, 2.2, 1.4, "Phone app\nlive readings, 3D panel\npush notifications", C_NET, fs=9)
ax.plot([11.4, 11.8, 11.8], [5.95, 5.95, 1.3], color="#7c3aed", lw=1.5)
arrow(ax, 11.8, 1.3, 11.4, 1.3, color="#7c3aed")
ax.text(11.9, 3.6, "Web Push\n+ live stream", fontsize=7, color="#7c3aed", rotation=90, va="center")
save(fig, "block")

# 2. Power circuit -----------------------------------------------------------
fig, ax = canvas(12, 5.2)
box(ax, 0.2, 2.0, 1.8, 1.4, "Solar panel\nSP30-36P\nVoc 21.7 V\nIsc 1.89 A", C_POWER, fs=8)
box(ax, 2.6, 2.0, 1.6, 1.4, "Hager\n2-pole switch\n16 A", C_GRAY, fs=8)
box(ax, 4.8, 3.4, 1.6, 1.0, "ACS712\n(in series, +)", C_SENSOR, fs=8)
box(ax, 4.8, 0.6, 1.6, 1.0, "Voltage module\n(across panel)", C_SENSOR, fs=8)
box(ax, 7.0, 2.0, 1.9, 1.4, "PWM charge\ncontroller", C_GRAY, fs=9, bold=True)
box(ax, 9.7, 3.4, 2.0, 1.1, "Battery 12 V 5 Ah\nUL5-12", C_POWER, fs=8)
box(ax, 9.7, 0.6, 2.0, 1.1, "Load\n12 V LED lamp", C_OUT, fs=8)
arrow(ax, 2.0, 2.95, 2.6, 2.95, "+", color="#dc2626")
arrow(ax, 2.0, 2.45, 2.6, 2.45, "-", color="#111827", off=(0, -0.3))
arrow(ax, 4.2, 2.95, 4.8, 3.9, "+", color="#dc2626")
arrow(ax, 6.4, 3.9, 7.0, 3.0, "PV +", color="#dc2626", fs=7)
arrow(ax, 4.2, 2.45, 7.0, 2.45, "PV -", color="#111827", fs=7, off=(0.6, -0.3))
arrow(ax, 6.4, 3.6, 6.0, 1.6, "", color="#dc2626")
arrow(ax, 5.0, 2.45, 5.3, 1.6, "", color="#111827")
arrow(ax, 8.9, 3.0, 9.7, 3.95, "BAT  [5 A fuse]", color="#b45309", fs=7, off=(-0.3, 0.05))
arrow(ax, 8.9, 2.4, 9.7, 1.15, "LOAD", color="#b45309", fs=7, off=(-0.25, -0.1))
ax.text(5.6, 0.25, "S -> Arduino A1", ha="center", fontsize=8, color="#166534")
ax.text(5.6, 4.6, "OUT -> Arduino A3", ha="center", fontsize=8, color="#166534")
save(fig, "power")

# 3. Uno to ESP32 link -------------------------------------------------------
fig, ax = canvas(10, 4.6)
box(ax, 0.3, 1.2, 2.4, 2.4, "Arduino Uno\n5 V logic", C_BOARD, bold=True)
box(ax, 7.3, 1.2, 2.4, 2.4, "ESP32\n3.3 V logic", C_BOARD, bold=True)
ax.plot([2.7, 3.6], [3.0, 3.0], color="#334155", lw=1.6)
ax.text(3.0, 3.1, "TX (pin 1)", fontsize=8)
ax.add_patch(plt.Rectangle((3.6, 2.85), 1.0, 0.3, fc="#fde68a", ec="#334155"))
ax.text(4.1, 3.25, "R1 = 1 kΩ", ha="center", fontsize=8)
ax.plot([4.6, 7.3], [3.0, 3.0], color="#334155", lw=1.6)
ax.plot([5.4], [3.0], "o", color="#334155")
ax.plot([5.4, 5.4], [3.0, 2.7], color="#334155", lw=1.6)
ax.add_patch(plt.Rectangle((5.25, 2.1), 0.3, 0.6, fc="#fde68a", ec="#334155"))
ax.text(5.7, 2.35, "R2 = 2.2 kΩ", fontsize=8)
ax.plot([5.4, 5.4], [2.1, 1.8], color="#334155", lw=1.6)
ax.plot([5.1, 5.7], [1.8, 1.8], color="#334155", lw=2)
ax.text(5.8, 1.7, "GND (shared)", fontsize=8)
ax.text(6.4, 3.1, "≈ 3.4 V -> G16 (RX2)", ha="center", fontsize=8)
ax.plot([2.7, 7.3], [1.4, 1.4], color="#2563eb", lw=1.6, ls="--")
ax.text(5.0, 1.75, "", fontsize=8)
ax.text(3.2, 1.05, "pin 9  <-  G17 (TX2): limits line, direct wire", fontsize=8, color="#2563eb")
ax.text(5.0, 4.2, "Vout = 5 V x 2.2 / (1 + 2.2) ≈ 3.44 V", ha="center", fontsize=10, fontweight="bold")
save(fig, "link")


# 4. Fault decision flow -----------------------------------------------------
def dbox(ax, x, y, w, h, text, color=C_GRAY, fs=8):
    box(ax, x - w / 2, y - h / 2, w, h, text, color, fs=fs)


fig, ax = canvas(11, 9)
dbox(ax, 5.5, 8.5, 3.6, 0.7, "Every 1 s: average 16 samples per sensor\nconvert to V, A, °C, light %", C_BOARD)
dbox(ax, 5.5, 7.4, 3.6, 0.7, "Light ≤ dark limit (10 %) for 3 readings?\n-> NIGHT flag (normal, not a fault)", C_SENSOR)
dbox(ax, 5.5, 6.3, 3.6, 0.7, "Bright?  light ≥ 60 %", C_SENSOR)
dbox(ax, 1.4, 5.0, 2.6, 1.0, "PANEL CUT\nbright and\nV ≤ 1.0 V", C_POWER)
dbox(ax, 4.1, 5.0, 2.6, 1.0, "LOW OUTPUT\nbright, V > 1.0 V\nand P ≤ 2.5 W", C_OUT)
dbox(ax, 6.9, 5.0, 2.6, 1.0, "SHADING\nsudden drop to\n10 % < light ≤ 30 %", C_OUT)
dbox(ax, 9.6, 5.0, 2.6, 1.0, "OVERHEAT\nT ≥ 50 °C\n(light not needed)", C_POWER)
dbox(ax, 5.5, 3.4, 6.4, 0.9, "Confirm: condition true for 3 readings in a row -> fault opens\nStays open at least 10 s; clears past its clear threshold", C_BOARD)
dbox(ax, 5.5, 1.9, 6.4, 0.9, "Outputs: LCD text, fault LED, 3 beeps (panel cut, overheat)\nfault bit in the R line -> ESP32 -> server -> push to phone", C_NET)
arrow(ax, 5.5, 8.15, 5.5, 7.75)
arrow(ax, 5.5, 7.05, 5.5, 6.65)
for xx in (1.4, 4.1, 6.9, 9.6):
    arrow(ax, 5.5, 5.95, xx, 5.5)
    arrow(ax, xx, 4.5, 5.5, 3.85)
arrow(ax, 5.5, 2.95, 5.5, 2.35)
save(fig, "faultflow")

# 5. Data path timeline --------------------------------------------------------
fig, ax = canvas(12, 3.4)
steps = [("Sensor\nchange", C_SENSOR), ("Uno\n3 readings\n≈ 3 s", C_BOARD), ("Serial line\n< 0.1 s", C_GRAY),
         ("ESP32 posts\nat once on\nfault change", C_BOARD), ("Server saves\nfault, sends\nWeb Push", C_NET),
         ("Phone\nnotification", C_NET)]
for i, (t, c) in enumerate(steps):
    box(ax, 0.2 + i * 2.0, 1.0, 1.6, 1.6, t, c, fs=9)
    if i:
        arrow(ax, 0.2 + i * 2.0 - 0.4, 1.8, 0.2 + i * 2.0, 1.8)
ax.text(6.0, 0.4, "Target: from the sensor change to the phone notification in under 10 s", ha="center", fontsize=10,
        fontweight="bold")
save(fig, "datapath")
print("ok")
