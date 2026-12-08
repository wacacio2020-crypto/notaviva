export interface DesktopFileEntry {
  path: string;
  content: string;
}

export function getDesktopBundleFiles(defaultSyncUrl: string): DesktopFileEntry[] {
  const safeSyncUrl = defaultSyncUrl.replace(/"/g, '');

  const mainPy = `import json
import os
import sqlite3
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

import requests
from PySide6.QtCore import Qt, QTimer
from PySide6.QtGui import QAction, QFont, QIcon, QKeySequence, QTextCharFormat, QTextListFormat
from PySide6.QtWidgets import (
    QAbstractItemView,
    QApplication,
    QComboBox,
    QDialog,
    QDialogButtonBox,
    QFormLayout,
    QHBoxLayout,
    QInputDialog,
    QLabel,
    QLineEdit,
    QListWidget,
    QListWidgetItem,
    QMainWindow,
    QMessageBox,
    QPushButton,
    QSplitter,
    QStatusBar,
    QTextEdit,
    QToolBar,
    QVBoxLayout,
    QWidget,
)


APP_NAME = "NotaViva Desktop"
DATA_DIR = Path.home() / ".notaviva"
DB_PATH = DATA_DIR / "vault.db"
CONFIG_PATH = DATA_DIR / "config.json"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class VaultDatabase:
    def __init__(self, db_path: Path):
        db_path.parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(str(db_path))
        self.conn.row_factory = sqlite3.Row
        self._init_schema()

    def _init_schema(self):
        cur = self.conn.cursor()
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS notebooks (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                color TEXT NOT NULL DEFAULT '#16a34a',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS notes (
                id TEXT PRIMARY KEY,
                notebook_id TEXT NOT NULL,
                title TEXT NOT NULL,
                content_html TEXT NOT NULL,
                content_text TEXT NOT NULL,
                tags_json TEXT NOT NULL DEFAULT '[]',
                is_favorite INTEGER NOT NULL DEFAULT 0,
                is_pinned INTEGER NOT NULL DEFAULT 0,
                is_trashed INTEGER NOT NULL DEFAULT 0,
                order_index REAL NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        try:
            cur.execute("ALTER TABLE notes ADD COLUMN order_index REAL NOT NULL DEFAULT 0")
        except sqlite3.OperationalError:
            pass
        try:
            cur.execute("ALTER TABLE notes ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0")
        except sqlite3.OperationalError:
            pass
        self.conn.commit()
        self._seed_if_empty()

    def _seed_if_empty(self):
        cur = self.conn.cursor()
        cur.execute("SELECT COUNT(*) FROM notebooks")
        if cur.fetchone()[0] == 0:
            now = utc_now_iso()
            nb_id = str(uuid.uuid4())
            cur.execute(
                "INSERT INTO notebooks (id, name, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
                (nb_id, "Caderno Inicial", "#16a34a", now, now),
            )
            cur.execute(
                """
                INSERT INTO notes (id, notebook_id, title, content_html, content_text, tags_json, is_favorite, is_pinned, is_trashed, order_index, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid.uuid4()),
                    nb_id,
                    "Bem-vindo ao NotaViva Desktop Nativo",
                    "<h2>Motor nativo independente de navegador</h2>"
                    "<p>Esta versão desktop roda diretamente em Qt6 (C++ nativo) com banco local SQLite.</p>"
                    "<ul><li>Funciona 100% offline no seu computador</li>"
                    "<li>Proteção contra edição acidental: clique em Editar quando quiser alterar a nota</li>"
                    "<li>Arraste as notas na lista ou use Subir/Descer para reorganizar</li></ul>",
                    "Motor nativo independente de navegador. Funciona 100% offline no seu computador.",
                    json.dumps(["bem-vindo", "desktop"]),
                    1,
                    1,
                    0,
                    0.0,
                    now,
                    now,
                ),
            )
            self.conn.commit()

    def get_notebooks(self):
        cur = self.conn.cursor()
        cur.execute("SELECT * FROM notebooks ORDER BY name COLLATE NOCASE ASC")
        return [dict(row) for row in cur.fetchall()]

    def create_notebook(self, name: str, color: str = "#16a34a"):
        now = utc_now_iso()
        nb_id = str(uuid.uuid4())
        self.conn.execute(
            "INSERT INTO notebooks (id, name, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
            (nb_id, name, color, now, now),
        )
        self.conn.commit()
        return nb_id

    def get_notes(self, view_filter: str = "all", notebook_id: Optional[str] = None, search: str = ""):
        cur = self.conn.cursor()
        query = "SELECT * FROM notes WHERE 1=1"
        params = []
        if view_filter == "trash":
            query += " AND is_trashed = 1"
        else:
            query += " AND is_trashed = 0"
            if view_filter == "favorites":
                query += " AND is_favorite = 1"
            elif view_filter == "notebook" and notebook_id:
                query += " AND notebook_id = ?"
                params.append(notebook_id)

        if search.strip():
            like = f"%{search.strip()}%"
            query += " AND (title LIKE ? OR content_text LIKE ? OR tags_json LIKE ?)"
            params.extend([like, like, like])

        query += " ORDER BY is_trashed ASC, is_pinned DESC, order_index ASC, updated_at DESC"
        cur.execute(query, params)
        return [dict(row) for row in cur.fetchall()]

    def get_note(self, note_id: str):
        cur = self.conn.cursor()
        cur.execute("SELECT * FROM notes WHERE id = ?", (note_id,))
        row = cur.fetchone()
        return dict(row) if row else None

    def create_note(self, notebook_id: str, title: str = "Nota sem título"):
        now = utc_now_iso()
        note_id = str(uuid.uuid4())
        cur = self.conn.cursor()
        cur.execute("SELECT COALESCE(MIN(order_index), 10) FROM notes")
        min_order = float(cur.fetchone()[0]) - 10.0
        self.conn.execute(
            """
            INSERT INTO notes (id, notebook_id, title, content_html, content_text, tags_json, is_favorite, is_pinned, is_trashed, order_index, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?)
            """,
            (note_id, notebook_id, title, "<p></p>", "", "[]", min_order, now, now),
        )
        self.conn.commit()
        return note_id

    def update_note(self, note_id: str, title: str, content_html: str, content_text: str, notebook_id: str, tags: List[str], is_favorite: bool, is_trashed: bool, is_pinned: bool = False):
        now = utc_now_iso()
        self.conn.execute(
            """
            UPDATE notes
            SET title = ?, content_html = ?, content_text = ?, notebook_id = ?, tags_json = ?, is_favorite = ?, is_pinned = ?, is_trashed = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                title,
                content_html,
                content_text,
                notebook_id,
                json.dumps(tags, ensure_ascii=False),
                1 if is_favorite else 0,
                1 if is_pinned else 0,
                1 if is_trashed else 0,
                now,
                note_id,
            ),
        )
        self.conn.commit()

    def reorder_notes(self, ordered_ids: List[str]):
        if len(ordered_ids) < 2:
            return
        cur = self.conn.cursor()
        cur.execute("SELECT id FROM notes WHERE is_trashed = 0 ORDER BY order_index ASC, updated_at DESC")
        all_ids = [row["id"] for row in cur.fetchall()]
        subset = set(ordered_ids)
        queue_idx = 0
        reordered_all: List[str] = []
        for nid in all_ids:
            if nid in subset and queue_idx < len(ordered_ids):
                reordered_all.append(ordered_ids[queue_idx])
                queue_idx += 1
            else:
                reordered_all.append(nid)
        for idx, nid in enumerate(reordered_all):
            self.conn.execute("UPDATE notes SET order_index = ? WHERE id = ?", (float(idx * 10), nid))
        self.conn.commit()

    def delete_note_forever(self, note_id: str):
        self.conn.execute("DELETE FROM notes WHERE id = ?", (note_id,))
        self.conn.commit()

    def export_vault_payload(self):
        notebooks = [
            {
                "id": nb["id"],
                "name": nb["name"],
                "color": nb["color"],
                "createdAt": nb["created_at"],
                "updatedAt": nb["updated_at"],
            }
            for nb in self.get_notebooks()
        ]
        cur = self.conn.cursor()
        cur.execute("SELECT * FROM notes")
        notes = []
        for row in cur.fetchall():
            n = dict(row)
            notes.append(
                {
                    "id": n["id"],
                    "notebookId": n["notebook_id"],
                    "title": n["title"],
                    "contentHtml": n["content_html"],
                    "contentText": n["content_text"],
                    "tags": json.loads(n["tags_json"] or "[]"),
                    "isFavorite": bool(n["is_favorite"]),
                    "isPinned": bool(n["is_pinned"]),
                    "isTrashed": bool(n["is_trashed"]),
                    "hasChecklist": "checkbox" in (n["content_html"] or ""),
                    "orderIndex": n["order_index"],
                    "createdAt": n["created_at"],
                    "updatedAt": n["updated_at"],
                }
            )
        return {"notebooks": notebooks, "notes": notes}

    def merge_remote_vault(self, payload: dict):
        for nb in payload.get("notebooks", []):
            cur = self.conn.cursor()
            cur.execute("SELECT updated_at FROM notebooks WHERE id = ?", (nb["id"],))
            existing = cur.fetchone()
            if not existing:
                self.conn.execute(
                    "INSERT INTO notebooks (id, name, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
                    (nb["id"], nb["name"], nb.get("color", "#16a34a"), nb["createdAt"], nb["updatedAt"]),
                )
            elif nb["updatedAt"] > existing["updated_at"]:
                self.conn.execute(
                    "UPDATE notebooks SET name = ?, color = ?, updated_at = ? WHERE id = ?",
                    (nb["name"], nb.get("color", "#16a34a"), nb["updatedAt"], nb["id"]),
                )

        for n in payload.get("notes", []):
            cur = self.conn.cursor()
            cur.execute("SELECT updated_at FROM notes WHERE id = ?", (n["id"],))
            existing = cur.fetchone()
            order_val = float(n.get("orderIndex", 0) or 0)
            if not existing:
                self.conn.execute(
                    """
                    INSERT INTO notes (id, notebook_id, title, content_html, content_text, tags_json, is_favorite, is_pinned, is_trashed, order_index, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        n["id"],
                        n["notebookId"],
                        n["title"],
                        n["contentHtml"],
                        n["contentText"],
                        json.dumps(n.get("tags", []), ensure_ascii=False),
                        1 if n.get("isFavorite") else 0,
                        1 if n.get("isPinned") else 0,
                        1 if n.get("isTrashed") else 0,
                        order_val,
                        n["createdAt"],
                        n["updatedAt"],
                    ),
                )
            elif n["updatedAt"] > existing["updated_at"]:
                self.conn.execute(
                    """
                    UPDATE notes
                    SET notebook_id = ?, title = ?, content_html = ?, content_text = ?, tags_json = ?, is_favorite = ?, is_pinned = ?, is_trashed = ?, order_index = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        n["notebookId"],
                        n["title"],
                        n["contentHtml"],
                        n["contentText"],
                        json.dumps(n.get("tags", []), ensure_ascii=False),
                        1 if n.get("isFavorite") else 0,
                        1 if n.get("isPinned") else 0,
                        1 if n.get("isTrashed") else 0,
                        order_val,
                        n["updatedAt"],
                        n["id"],
                    ),
                )
        self.conn.commit()


class SyncSettingsDialog(QDialog):
    def __init__(self, current_url: str, parent=None):
        super().__init__(parent)
        self.setWindowTitle("Sincronização Web (Opcional)")
        self.setMinimumWidth(420)
        layout = QFormLayout(self)
        self.url_input = QLineEdit(current_url)
        self.url_input.setPlaceholderText("http://localhost:3000")
        layout.addRow("URL do Servidor NotaViva:", self.url_input)
        buttons = QDialogButtonBox(QDialogButtonBox.Ok | QDialogButtonBox.Cancel)
        buttons.accepted.connect(self.accept)
        buttons.rejected.connect(self.reject)
        layout.addRow(buttons)

    def get_url(self) -> str:
        return self.url_input.text().strip().rstrip("/")


class NotaVivaMainWindow(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle(APP_NAME)
        self.resize(1280, 800)

        self.db = VaultDatabase(DB_PATH)
        self.sync_url = self._load_sync_url()
        self.current_view = "all"
        self.current_notebook_id: Optional[str] = None
        self.current_note_id: Optional[str] = None
        self._loading_note = False
        self.is_editing = False
        self._unlock_next_load = False
        self.formatting_actions: List[QAction] = []

        self.save_timer = QTimer(self)
        self.save_timer.setSingleShot(True)
        self.save_timer.setInterval(450)
        self.save_timer.timeout.connect(self.save_current_note)

        self._build_ui()
        self._apply_styles()
        self.refresh_notebooks()
        self.refresh_notes()

    def _load_sync_url(self) -> str:
        if CONFIG_PATH.exists():
            try:
                data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
                return data.get("syncUrl", "${safeSyncUrl}")
            except Exception:
                pass
        return "${safeSyncUrl}"

    def _save_sync_url(self, url: str):
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        CONFIG_PATH.write_text(json.dumps({"syncUrl": url}, indent=2), encoding="utf-8")
        self.sync_url = url

    def _build_ui(self):
        toolbar = QToolBar("Formatação")
        toolbar.setMovable(False)
        self.addToolBar(toolbar)

        act_new = QAction("+ Nova Nota", self)
        act_new.setShortcut(QKeySequence("Ctrl+N"))
        act_new.triggered.connect(self.create_new_note)
        toolbar.addAction(act_new)

        act_nb = QAction("+ Caderno", self)
        act_nb.triggered.connect(self.create_new_notebook)
        toolbar.addAction(act_nb)

        toolbar.addSeparator()

        act_bold = QAction("Negrito", self)
        act_bold.setShortcut(QKeySequence("Ctrl+B"))
        act_bold.triggered.connect(self.toggle_bold)
        toolbar.addAction(act_bold)

        act_italic = QAction("Itálico", self)
        act_italic.setShortcut(QKeySequence("Ctrl+I"))
        act_italic.triggered.connect(self.toggle_italic)
        toolbar.addAction(act_italic)

        act_underline = QAction("Sublinhado", self)
        act_underline.setShortcut(QKeySequence("Ctrl+U"))
        act_underline.triggered.connect(self.toggle_underline)
        toolbar.addAction(act_underline)

        act_list = QAction("Lista", self)
        act_list.triggered.connect(self.insert_bullet_list)
        toolbar.addAction(act_list)

        self.formatting_actions = [act_bold, act_italic, act_underline, act_list]

        toolbar.addSeparator()

        act_sync = QAction("Sincronizar Agora", self)
        act_sync.triggered.connect(self.sync_with_server)
        toolbar.addAction(act_sync)

        act_cfg = QAction("Configurar Servidor", self)
        act_cfg.triggered.connect(self.open_sync_settings)
        toolbar.addAction(act_cfg)

        splitter = QSplitter(Qt.Horizontal)
        self.setCentralWidget(splitter)

        # Pane 1: Sidebar
        sidebar = QWidget()
        sidebar.setMinimumWidth(210)
        sidebar.setMaximumWidth(280)
        sb_layout = QVBoxLayout(sidebar)
        sb_layout.setContentsMargins(10, 12, 10, 12)
        sb_layout.setSpacing(8)

        brand = QLabel("NotaViva")
        brand_font = QFont()
        brand_font.setPointSize(14)
        brand_font.setBold(True)
        brand.setFont(brand_font)
        sb_layout.addWidget(brand)

        self.views_list = QListWidget()
        self.views_list.setMaximumHeight(110)
        for label, key in [("Todas as Notas", "all"), ("Favoritas", "favorites"), ("Lixeira", "trash")]:
            item = QListWidgetItem(label)
            item.setData(Qt.UserRole, key)
            self.views_list.addItem(item)
        self.views_list.currentItemChanged.connect(self.on_view_selected)
        sb_layout.addWidget(self.views_list)

        nb_header = QLabel("Cadernos")
        nb_header.setStyleSheet("color: #64748b; font-weight: 600; margin-top: 8px;")
        sb_layout.addWidget(nb_header)

        self.notebooks_list = QListWidget()
        self.notebooks_list.currentItemChanged.connect(self.on_notebook_selected)
        sb_layout.addWidget(self.notebooks_list)

        splitter.addWidget(sidebar)

        # Pane 2: Note List (with drag-and-drop & move buttons)
        list_pane = QWidget()
        list_pane.setMinimumWidth(260)
        list_pane.setMaximumWidth(360)
        lp_layout = QVBoxLayout(list_pane)
        lp_layout.setContentsMargins(10, 12, 10, 12)
        lp_layout.setSpacing(8)

        self.search_input = QLineEdit()
        self.search_input.setPlaceholderText("Buscar nas notas...")
        self.search_input.textChanged.connect(self.refresh_notes)
        lp_layout.addWidget(self.search_input)

        reorder_row = QHBoxLayout()
        reorder_hint = QLabel("Arraste ou mova:")
        reorder_hint.setStyleSheet("color: #64748b; font-size: 11px;")
        reorder_row.addWidget(reorder_hint, 1)

        self.move_up_btn = QPushButton("↑ Subir")
        self.move_up_btn.clicked.connect(lambda: self.move_selected_note(-1))
        reorder_row.addWidget(self.move_up_btn)

        self.move_down_btn = QPushButton("↓ Descer")
        self.move_down_btn.clicked.connect(lambda: self.move_selected_note(1))
        reorder_row.addWidget(self.move_down_btn)
        lp_layout.addLayout(reorder_row)

        self.notes_list = QListWidget()
        self.notes_list.setDragDropMode(QAbstractItemView.InternalMove)
        self.notes_list.setDefaultDropAction(Qt.MoveAction)
        self.notes_list.currentItemChanged.connect(self.on_note_selected)
        self.notes_list.model().rowsMoved.connect(self.on_notes_reordered)
        lp_layout.addWidget(self.notes_list)

        splitter.addWidget(list_pane)

        # Pane 3: Rich Editor
        editor_pane = QWidget()
        ep_layout = QVBoxLayout(editor_pane)
        ep_layout.setContentsMargins(18, 14, 18, 14)
        ep_layout.setSpacing(10)

        meta_row = QHBoxLayout()
        self.notebook_combo = QComboBox()
        self.notebook_combo.currentIndexChanged.connect(self.schedule_save)
        meta_row.addWidget(QLabel("Caderno:"))
        meta_row.addWidget(self.notebook_combo)

        self.tags_input = QLineEdit()
        self.tags_input.setPlaceholderText("Etiquetas separadas por vírgula...")
        self.tags_input.textEdited.connect(self.schedule_save)
        meta_row.addWidget(self.tags_input, 1)

        self.edit_lock_btn = QPushButton("Editar")
        self.edit_lock_btn.setCheckable(True)
        self.edit_lock_btn.clicked.connect(self.toggle_editing_mode)
        meta_row.addWidget(self.edit_lock_btn)

        self.pin_btn = QPushButton("Fixar")
        self.pin_btn.setCheckable(True)
        self.pin_btn.clicked.connect(self.toggle_pin_current_note)
        meta_row.addWidget(self.pin_btn)

        self.fav_btn = QPushButton("Favoritar")
        self.fav_btn.setCheckable(True)
        self.fav_btn.clicked.connect(self.toggle_favorite_current_note)
        meta_row.addWidget(self.fav_btn)

        self.trash_btn = QPushButton("Mover p/ Lixeira")
        self.trash_btn.clicked.connect(self.toggle_trash_current_note)
        meta_row.addWidget(self.trash_btn)

        ep_layout.addLayout(meta_row)

        self.title_input = QLineEdit()
        title_font = QFont()
        title_font.setPointSize(16)
        title_font.setBold(True)
        self.title_input.setFont(title_font)
        self.title_input.setPlaceholderText("Título da nota...")
        self.title_input.textEdited.connect(self.schedule_save)
        ep_layout.addWidget(self.title_input)

        self.editor = QTextEdit()
        self.editor.setAcceptRichText(True)
        self.editor.textChanged.connect(self.schedule_save)
        ep_layout.addWidget(self.editor, 1)

        splitter.addWidget(editor_pane)
        splitter.setSizes([230, 300, 750])

        self.status_bar = QStatusBar()
        self.setStatusBar(self.status_bar)
        self.status_bar.showMessage(f"Banco local SQLite ativo: {DB_PATH}")

    def _apply_styles(self):
        self.setStyleSheet(
            """
            QMainWindow, QWidget { background: #020617; color: #e2e8f0; }
            QToolBar { background: #0f172a; border-bottom: 1px solid #1e293b; padding: 4px; spacing: 6px; }
            QToolBar QToolButton { color: #e2e8f0; padding: 4px 8px; border-radius: 4px; }
            QToolBar QToolButton:hover { background: #1e293b; }
            QToolBar QToolButton:disabled { color: #475569; }
            QListWidget { border: 1px solid #1e293b; border-radius: 6px; background: #0f172a; color: #e2e8f0; outline: none; }
            QListWidget::item { padding: 8px 10px; border-bottom: 1px solid #1e293b; }
            QListWidget::item:selected { background: #064e3b; color: #6ee7b7; font-weight: 600; }
            QLineEdit, QComboBox { border: 1px solid #334155; border-radius: 6px; padding: 6px 8px; background: #0f172a; color: #f8fafc; }
            QComboBox QAbstractItemView { background: #0f172a; color: #f8fafc; selection-background-color: #064e3b; }
            QTextEdit { border: 1px solid #1e293b; border-radius: 8px; padding: 12px; font-size: 14px; line-height: 1.5; background: #020617; color: #e2e8f0; }
            QPushButton { border: 1px solid #334155; border-radius: 6px; padding: 6px 12px; background: #0f172a; color: #e2e8f0; }
            QPushButton:hover { background: #1e293b; }
            QPushButton:disabled { color: #475569; border-color: #1e293b; }
            QPushButton:checked { background: #16a34a; color: #ffffff; border-color: #15803d; }
            QStatusBar { background: #0f172a; color: #94a3b8; border-top: 1px solid #1e293b; }
            QSplitter::handle { background: #1e293b; }
            """
        )

    def refresh_notebooks(self):
        notebooks = self.db.get_notebooks()
        self.notebooks_list.blockSignals(True)
        self.notebooks_list.clear()
        for nb in notebooks:
            item = QListWidgetItem(nb["name"])
            item.setData(Qt.UserRole, nb["id"])
            self.notebooks_list.addItem(item)
        self.notebooks_list.blockSignals(False)

        self.notebook_combo.blockSignals(True)
        self.notebook_combo.clear()
        for nb in notebooks:
            self.notebook_combo.addItem(nb["name"], nb["id"])
        self.notebook_combo.blockSignals(False)

    def refresh_notes(self):
        can_reorder = self.current_view != "trash" and not self.search_input.text().strip()
        self.notes_list.setDragEnabled(can_reorder)
        self.notes_list.setAcceptDrops(can_reorder)
        self.move_up_btn.setEnabled(can_reorder)
        self.move_down_btn.setEnabled(can_reorder)

        notes = self.db.get_notes(
            view_filter=self.current_view,
            notebook_id=self.current_notebook_id,
            search=self.search_input.text(),
        )
        self.notes_list.blockSignals(True)
        self.notes_list.clear()
        selected_row = -1
        for idx, n in enumerate(notes):
            title = n["title"].strip() or "Nota sem título"
            pin_prefix = "📌 " if n.get("is_pinned") else ""
            star_prefix = "★ " if n["is_favorite"] else ""
            snippet = (n["content_text"] or "").strip().replace("\\n", " ")[:65]
            item = QListWidgetItem(f"{pin_prefix}{star_prefix}{title}\\n{snippet}")
            item.setData(Qt.UserRole, n["id"])
            self.notes_list.addItem(item)
            if n["id"] == self.current_note_id:
                selected_row = idx
        self.notes_list.blockSignals(False)

        if selected_row >= 0:
            self.notes_list.setCurrentRow(selected_row)
        elif notes:
            self.notes_list.setCurrentRow(0)
        else:
            self.load_note(None)

    def set_editing_mode(self, editing: bool, is_trashed: bool = False):
        can_edit = editing and not is_trashed and bool(self.current_note_id)
        self.is_editing = can_edit
        self.title_input.setReadOnly(not can_edit)
        self.editor.setReadOnly(not can_edit)
        self.tags_input.setReadOnly(not can_edit)
        self.notebook_combo.setEnabled(can_edit)
        self.trash_btn.setEnabled(bool(self.current_note_id) and (can_edit or is_trashed))
        for act in self.formatting_actions:
            act.setEnabled(can_edit)

        self.edit_lock_btn.setEnabled(bool(self.current_note_id) and not is_trashed)
        self.edit_lock_btn.setChecked(can_edit)
        self.edit_lock_btn.setText("Bloquear" if can_edit else "Editar")
        if self.current_note_id and not is_trashed and not can_edit:
            self.status_bar.showMessage("Protegida (somente leitura) — clique em Editar para alterar", 3000)

    def toggle_editing_mode(self):
        if not self.current_note_id:
            return
        note = self.db.get_note(self.current_note_id)
        if not note or note["is_trashed"]:
            return
        self.set_editing_mode(not self.is_editing, bool(note["is_trashed"]))
        if self.is_editing:
            self.editor.setFocus()

    def on_view_selected(self, current: Optional[QListWidgetItem]):
        if not current:
            return
        self.notebooks_list.clearSelection()
        self.current_view = current.data(Qt.UserRole)
        self.current_notebook_id = None
        self.refresh_notes()

    def on_notebook_selected(self, current: Optional[QListWidgetItem]):
        if not current:
            return
        self.views_list.clearSelection()
        self.current_view = "notebook"
        self.current_notebook_id = current.data(Qt.UserRole)
        self.refresh_notes()

    def on_note_selected(self, current: Optional[QListWidgetItem]):
        if not current:
            return
        note_id = current.data(Qt.UserRole)
        self.load_note(note_id)

    def load_note(self, note_id: Optional[str]):
        self._loading_note = True
        self.current_note_id = note_id
        if not note_id:
            self.title_input.setText("")
            self.editor.setHtml("")
            self.tags_input.setText("")
            self.pin_btn.setChecked(False)
            self.fav_btn.setChecked(False)
            self.title_input.setEnabled(False)
            self.editor.setEnabled(False)
            self.set_editing_mode(False, False)
            self._loading_note = False
            return

        note = self.db.get_note(note_id)
        if not note:
            self._loading_note = False
            return

        self.title_input.setEnabled(True)
        self.editor.setEnabled(True)
        self.title_input.setText(note["title"])
        self.editor.setHtml(note["content_html"])
        tags = json.loads(note["tags_json"] or "[]")
        self.tags_input.setText(", ".join(tags))
        self.pin_btn.setChecked(bool(note.get("is_pinned")))
        self.pin_btn.setEnabled(not bool(note["is_trashed"]))
        self.fav_btn.setChecked(bool(note["is_favorite"]))
        self.trash_btn.setText("Restaurar" if note["is_trashed"] else "Mover p/ Lixeira")

        idx = self.notebook_combo.findData(note["notebook_id"])
        if idx >= 0:
            self.notebook_combo.setCurrentIndex(idx)

        unlock = self._unlock_next_load
        self._unlock_next_load = False
        self.set_editing_mode(unlock, bool(note["is_trashed"]))
        self._loading_note = False

    def on_notes_reordered(self, *args):
        ordered_ids = []
        for i in range(self.notes_list.count()):
            item = self.notes_list.item(i)
            if item:
                ordered_ids.append(item.data(Qt.UserRole))
        if len(ordered_ids) >= 2:
            self.db.reorder_notes(ordered_ids)
            self.status_bar.showMessage("Ordem das notas salva", 2000)

    def move_selected_note(self, offset: int):
        row = self.notes_list.currentRow()
        target = row + offset
        if row < 0 or target < 0 or target >= self.notes_list.count():
            return
        self.notes_list.blockSignals(True)
        item = self.notes_list.takeItem(row)
        self.notes_list.insertItem(target, item)
        self.notes_list.setCurrentRow(target)
        self.notes_list.blockSignals(False)
        self.on_notes_reordered()

    def schedule_save(self):
        if self._loading_note or not self.current_note_id or not self.is_editing:
            return
        self.status_bar.showMessage("Editando...")
        self.save_timer.start()

    def save_current_note(self):
        if not self.current_note_id or not self.is_editing:
            return
        note = self.db.get_note(self.current_note_id)
        if not note:
            return
        tags = [t.strip() for t in self.tags_input.text().split(",") if t.strip()]
        nb_id = self.notebook_combo.currentData() or note["notebook_id"]
        self.db.update_note(
            self.current_note_id,
            self.title_input.text().strip() or "Nota sem título",
            self.editor.toHtml(),
            self.editor.toPlainText(),
            nb_id,
            tags,
            self.fav_btn.isChecked(),
            bool(note["is_trashed"]),
            self.pin_btn.isChecked(),
        )
        self.status_bar.showMessage("Salvo localmente no SQLite", 2500)
        self.refresh_notes_preserving_lock()

    def refresh_notes_preserving_lock(self):
        prev_editing = self.is_editing
        self._unlock_next_load = prev_editing
        self.refresh_notes()

    def toggle_pin_current_note(self):
        if not self.current_note_id:
            return
        note = self.db.get_note(self.current_note_id)
        if not note or note["is_trashed"]:
            return
        self.db.update_note(
            note["id"],
            note["title"],
            note["content_html"],
            note["content_text"],
            note["notebook_id"],
            json.loads(note["tags_json"] or "[]"),
            bool(note["is_favorite"]),
            bool(note["is_trashed"]),
            self.pin_btn.isChecked(),
        )
        self.status_bar.showMessage("Fixação atualizada", 2000)
        self.refresh_notes_preserving_lock()

    def toggle_favorite_current_note(self):
        if not self.current_note_id:
            return
        note = self.db.get_note(self.current_note_id)
        if not note:
            return
        self.db.update_note(
            note["id"],
            note["title"],
            note["content_html"],
            note["content_text"],
            note["notebook_id"],
            json.loads(note["tags_json"] or "[]"),
            self.fav_btn.isChecked(),
            bool(note["is_trashed"]),
            bool(note.get("is_pinned")),
        )
        self.status_bar.showMessage("Favoritos atualizados", 2000)
        self.refresh_notes_preserving_lock()

    def create_new_note(self):
        notebooks = self.db.get_notebooks()
        if not notebooks:
            nb_id = self.db.create_notebook("Geral")
            self.refresh_notebooks()
        else:
            nb_id = self.current_notebook_id or notebooks[0]["id"]
        note_id = self.db.create_note(nb_id, "Nova nota")
        if self.current_view == "trash":
            self.current_view = "all"
        self.current_note_id = note_id
        self._unlock_next_load = True
        self.refresh_notes()
        self.title_input.setFocus()
        self.title_input.selectAll()

    def create_new_notebook(self):
        name, ok = QInputDialog.getText(self, "Novo Caderno", "Nome do caderno:")
        if ok and name.strip():
            self.db.create_notebook(name.strip())
            self.refresh_notebooks()

    def toggle_trash_current_note(self):
        if not self.current_note_id:
            return
        note = self.db.get_note(self.current_note_id)
        if not note:
            return
        if note["is_trashed"]:
            self.db.update_note(
                note["id"],
                note["title"],
                note["content_html"],
                note["content_text"],
                note["notebook_id"],
                json.loads(note["tags_json"] or "[]"),
                bool(note["is_favorite"]),
                False,
                False,
            )
            self.status_bar.showMessage("Nota restaurada", 2500)
        else:
            self.db.update_note(
                note["id"],
                note["title"],
                note["content_html"],
                note["content_text"],
                note["notebook_id"],
                json.loads(note["tags_json"] or "[]"),
                False,
                True,
                False,
            )
            self.status_bar.showMessage("Nota movida para a lixeira", 2500)
        self.refresh_notes()

    def toggle_bold(self):
        if not self.is_editing:
            return
        fmt = QTextCharFormat()
        fmt.setFontWeight(QFont.Normal if self.editor.fontWeight() == QFont.Bold else QFont.Bold)
        self.editor.mergeCurrentCharFormat(fmt)

    def toggle_italic(self):
        if not self.is_editing:
            return
        self.editor.setFontItalic(not self.editor.fontItalic())

    def toggle_underline(self):
        if not self.is_editing:
            return
        self.editor.setFontUnderline(not self.editor.fontUnderline())

    def insert_bullet_list(self):
        if not self.is_editing:
            return
        cursor = self.editor.textCursor()
        cursor.insertList(QTextListFormat.ListDisc)

    def open_sync_settings(self):
        dlg = SyncSettingsDialog(self.sync_url, self)
        if dlg.exec():
            self._save_sync_url(dlg.get_url())
            self.status_bar.showMessage(f"Servidor configurado: {self.sync_url}", 3000)

    def sync_with_server(self):
        if not self.sync_url:
            self.open_sync_settings()
            if not self.sync_url:
                return
        self.save_current_note()
        try:
            payload = self.db.export_vault_payload()
            resp = requests.post(f"{self.sync_url}/api/sync", json=payload, timeout=10)
            resp.raise_for_status()
            merged = resp.json()
            self.db.merge_remote_vault(merged)
            self.refresh_notebooks()
            self.refresh_notes()
            self.status_bar.showMessage("Sincronização concluída com sucesso!", 4000)
        except Exception as exc:
            QMessageBox.warning(
                self,
                "Erro na Sincronização",
                f"Não foi possível conectar ao servidor ({self.sync_url}).\\nSuas notas continuam salvas localmente.\\n\\nDetalhe: {exc}",
            )


def main():
    app = QApplication(sys.argv)
    app.setApplicationName(APP_NAME)
    window = NotaVivaMainWindow()
    window.show()
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
`;

  const requirementsTxt = `PySide6>=6.7.0
requests>=2.31.0
`;

  const pyinstallerSpec = `# -*- mode: python ; coding: utf-8 -*-

a = Analysis(
    ['main.py'],
    pathex=[],
    binaries=[],
    datas=[],
    hiddenimports=[],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=['PySide6.QtWebEngineCore', 'PySide6.QtWebEngineWidgets', 'PySide6.QtWebChannel', 'tkinter'],
    noarchive=False,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='NotaViva',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
)
coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name='NotaViva',
)
`;

  const installerIss = `; Script Inno Setup para gerar o instalador nativo do NotaViva Desktop (Windows)
#define MyAppName "NotaViva"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "NotaViva Independente"
#define MyAppExeName "NotaViva.exe"

[Setup]
AppId={{8D4F12C1-4E53-4A98-9D2B-4E12C90A1001}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\\{#MyAppName}
DefaultGroupName={#MyAppName}
OutputDir=output_installer
OutputBaseFilename=NotaViva-Setup-{#MyAppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\\BrazilianPortuguese.isl"

[Tasks]
Name: "desktopicon"; Description: "Criar atalho na Área de Trabalho"; GroupDescription: "Atalhos:"; Flags: unchecked

[Files]
Source: "dist\\NotaViva\\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\\{#MyAppName}"; Filename: "{app}\\{#MyAppExeName}"
Name: "{autodesktop}\\{#MyAppName}"; Filename: "{app}\\{#MyAppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\\{#MyAppExeName}"; Description: "Iniciar {#MyAppName}"; Flags: nowait postinstall skipifsilent
`;

  const buildBat = `@echo off
setlocal enabledelayedexpansion
echo ====================================================
echo   NotaViva Desktop - Compilador Nativo (Sem Browser)
echo ====================================================

set "PY_CMD="
where python >nul 2>nul
if %errorlevel%==0 (
    set "PY_CMD=python"
) else (
    where py >nul 2>nul
    if %errorlevel%==0 (
        set "PY_CMD=py -3"
    )
)

if "%PY_CMD%"=="" (
    echo [ERRO] Python nao encontrado no PATH. Instale o Python 3.10+ marcando "Add Python to PATH".
    pause
    exit /b 1
)

echo Usando Python: %PY_CMD%
if not exist ".venv\\Scripts\\python.exe" (
    %PY_CMD% -m venv .venv
    if errorlevel 1 (
        echo [ERRO] Falha ao criar ambiente virtual .venv.
        pause
        exit /b 1
    )
)

call .venv\\Scripts\\activate
python -m pip install --upgrade pip
pip install -r requirements.txt
if errorlevel 1 (
    echo [ERRO] Falha ao instalar PySide6 / requests.
    pause
    exit /b 1
)

echo Set WshShell = CreateObject("WScript.Shell") > "Abrir_NotaViva.vbs"
echo WshShell.CurrentDirectory = "%~dp0" >> "Abrir_NotaViva.vbs"
echo WshShell.Run """%~dp0.venv\\Scripts\\pythonw.exe"" ""%~dp0main.py""", 0, False >> "Abrir_NotaViva.vbs"
echo [OK] Atalho direto criado: Abrir_NotaViva.vbs

pip install pyinstaller
if errorlevel 1 (
    echo [AVISO] Falha ao instalar PyInstaller. Use o arquivo Abrir_NotaViva.vbs para abrir o app.
    pause
    exit /b 0
)

for /f "delims=" %%P in ('python -c "import sys; print(sys.base_prefix)"') do set "PY_BASE=%%P"
set "PATH=%~dp0.venv\\Scripts;%PY_BASE%;%PY_BASE%\\DLLs;%SystemRoot%\\System32;%SystemRoot%;%SystemRoot%\\System32\\Wbem"

if exist build rmdir /s /q build
if exist dist rmdir /s /q dist
pyinstaller --clean -y notaviva.spec
if errorlevel 1 (
    echo [AVISO] Falha na compilacao com PyInstaller (conflito de C++ Runtime no Windows).
    echo Voce ainda pode abrir o NotaViva Desktop diretamente clicando em: Abrir_NotaViva.vbs
    pause
    exit /b 0
)

echo.
echo Executavel nativo gerado em: dist\\NotaViva\\NotaViva.exe
echo.

set "ISCC_CMD="
if exist "%ProgramFiles(x86)%\\Inno Setup 6\\ISCC.exe" set "ISCC_CMD=%ProgramFiles(x86)%\\Inno Setup 6\\ISCC.exe"
if "%ISCC_CMD%"=="" if exist "%ProgramFiles%\\Inno Setup 6\\ISCC.exe" set "ISCC_CMD=%ProgramFiles%\\Inno Setup 6\\ISCC.exe"
if "%ISCC_CMD%"=="" if exist "%LOCALAPPDATA%\\Programs\\Inno Setup 6\\ISCC.exe" set "ISCC_CMD=%LOCALAPPDATA%\\Programs\\Inno Setup 6\\ISCC.exe"
if "%ISCC_CMD%"=="" (
    for /f "delims=" %%I in ('where ISCC.exe 2^>nul') do set "ISCC_CMD=%%I"
)

if not "%ISCC_CMD%"=="" (
    echo Compilando instalador com Inno Setup: "%ISCC_CMD%"
    "%ISCC_CMD%" installer.iss
    if errorlevel 1 (
        echo [ERRO] Falha ao compilar installer.iss no Inno Setup.
    ) else (
        echo.
        echo [SUCESSO] Instalador pronto em: output_installer\\NotaViva-Setup-1.0.0.exe
    )
) else (
    echo Inno Setup 6 nao encontrado automaticamente.
    echo Abra o arquivo installer.iss manualmente no Inno Setup e clique em Compile.
)
pause
`;

  const buildSh = `#!/usr/bin/env bash
set -e
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt pyinstaller
pyinstaller --clean notaviva.spec
echo "Binário nativo gerado em: dist/NotaViva/"
`;

  const readmeMd = `# NotaViva Desktop Nativo (Motor Próprio — Zero Navegador)

Este pacote contém o código-fonte completo do **NotaViva Desktop**, construído sobre **Qt6 (PySide6)** + **SQLite local**.

## Por que este motor é independente de navegador?
- **Sem Chromium, sem Electron, sem WebView**: Toda a interface, o editor de texto rico (\`QTextDocument\`) e a renderização de janelas usam widgets C++ nativos do Qt6.
- **Offline-first real**: Todas as notas e cadernos ficam gravados em \`~/.notaviva/vault.db\` (SQLite local).
- **Sincronização opcional**: Você pode usar 100% offline ou apontar para qualquer servidor Web NotaViva (\`http://localhost:3000\` ou seu domínio próprio).

## Como gerar o Executável e o Instalador no Windows
1. Instale **Python 3.11+** e (opcional para o instalador) **Inno Setup 6**.
2. Execute \`build_windows.bat\`.
3. O script cria automaticamente \`Abrir_NotaViva.vbs\` (abre direto sem janela de terminal), além de compilar \`dist\\NotaViva\\NotaViva.exe\` e \`output_installer\\NotaViva-Setup-1.0.0.exe\`.

## Como rodar diretamente ou compilar no Linux / macOS
\`\`\`bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python main.py
\`\`\`
Ou execute \`./build_linux_macos.sh\` para gerar o pacote nativo compilado.
`;

  return [
    { path: 'main.py', content: mainPy },
    { path: 'requirements.txt', content: requirementsTxt },
    { path: 'notaviva.spec', content: pyinstallerSpec },
    { path: 'installer.iss', content: installerIss },
    { path: 'build_windows.bat', content: buildBat },
    { path: 'build_linux_macos.sh', content: buildSh },
    { path: 'README_INSTALADOR.md', content: readmeMd },
  ];
}
