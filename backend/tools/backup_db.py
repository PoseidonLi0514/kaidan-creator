"""SQLite 一致性快照备份 / 恢复。

为什么不能直接 cp：
    SQLite 运行中写入是先改 page、再改 journal/wal。cp 是逐字节拷文件，
    可能刚好把「已写入新页、还没落盘旧页」的中间态抄下来 —— 拿到的是一个
    自相矛盾的库，打开时报 "database disk image is malformed"。
    另外 -journal / -wal / -shm 旁文件不在同一时刻被一起拷，事务也就断了。
本脚本走 sqlite3 的在线备份 API（source.backup(target)）：它在读一致快照，
写事务会被引擎自己串行化，服务不用停。

用法（在 backend/ 下）：
    python tools/backup_db.py                    # 备份一次，保留最近 7 份
    python tools/backup_db.py --keep 30          # 保留最近 30 份
    python tools/backup_db.py --list             # 列出已有快照
    python tools/backup_db.py --restore <文件>    # 恢复（会先给当前库留一份安全副本）

退出码：0 成功；1 参数/文件错误；2 校验失败。
"""

from __future__ import annotations

import argparse
import shutil
import sqlite3
import sys
from datetime import datetime
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.config import settings  # noqa: E402

DEFAULT_OUT_DIR = BACKEND_DIR / "backups"
SNAPSHOT_GLOB = "kaidan-*.db"


def default_db_path() -> Path:
    """优先 DATABASE_URL 解析出的文件，其次 DATABASE_PATH。"""
    resolved = settings.sqlite_file
    if resolved is None:
        raise SystemExit("DATABASE_URL 不是文件型 SQLite，无法备份（检查 backend/.env）")
    return resolved


def table_counts(conn: sqlite3.Connection) -> dict[str, int]:
    """逐表行数，恢复前后对比用。"""
    names = [
        row[0]
        for row in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        )
    ]
    return {name: conn.execute(f'SELECT COUNT(*) FROM "{name}"').fetchone()[0] for name in names}


def verify(path: Path) -> tuple[bool, str, dict[str, int]]:
    """integrity_check + 行数统计。"""
    conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        result = conn.execute("PRAGMA integrity_check").fetchone()[0]
        if result != "ok":
            return False, result, {}
        return True, "ok", table_counts(conn)
    finally:
        conn.close()


def make_snapshot(db_path: Path, out_dir: Path, verify_after: bool = True) -> Path:
    if not db_path.exists():
        raise SystemExit(f"数据库不存在：{db_path}")

    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    target = out_dir / f"kaidan-{stamp}.db"
    # 同一秒内连跑两次时，别覆盖上一份
    seq = 1
    while target.exists():
        target = out_dir / f"kaidan-{stamp}-{seq}.db"
        seq += 1

    source = sqlite3.connect(db_path)
    dest = sqlite3.connect(target)
    try:
        # 在线备份 API：一致性快照，不需要停服务
        source.backup(dest)
    finally:
        dest.close()
        source.close()

    print(f"快照写入：{target}")
    print(f"大小：{target.stat().st_size} 字节")

    if verify_after:
        ok, detail, counts = verify(target)
        if not ok:
            print(f"校验失败：{detail}", file=sys.stderr)
            sys.exit(2)
        print(f"integrity_check：{detail}")
        print("行数：" + ", ".join(f"{k}={v}" for k, v in counts.items()))
    return target


def prune(out_dir: Path, keep: int) -> list[Path]:
    """按修改时间保留最近 keep 份，返回被删列表。"""
    snapshots = sorted(out_dir.glob(SNAPSHOT_GLOB), key=lambda p: p.stat().st_mtime, reverse=True)
    removed = []
    for old in snapshots[keep:]:
        old.unlink()
        removed.append(old)
    return removed


def list_snapshots(out_dir: Path) -> None:
    snapshots = sorted(out_dir.glob(SNAPSHOT_GLOB), key=lambda p: p.stat().st_mtime, reverse=True)
    if not snapshots:
        print(f"{out_dir} 下还没有快照")
        return
    print(f"{out_dir} 下的快照（新 → 旧）：")
    for path in snapshots:
        size_kb = path.stat().st_size / 1024
        mtime = datetime.fromtimestamp(path.stat().st_mtime).strftime("%Y-%m-%d %H:%M:%S")
        print(f"  {path.name}  {size_kb:8.1f} KB  {mtime}")


def restore(snapshot: Path, db_path: Path) -> None:
    if not snapshot.exists():
        raise SystemExit(f"快照不存在：{snapshot}")

    ok, detail, snap_counts = verify(snapshot)
    if not ok:
        raise SystemExit(f"快照自身校验失败（{detail}），拒绝恢复")

    # 恢复前给当前库留一份，防止恢复错了没退路
    if db_path.exists():
        safety = db_path.with_name(
            f"{db_path.stem}-before-restore-{datetime.now().strftime('%Y%m%d-%H%M%S')}{db_path.suffix}"
        )
        shutil.copy2(db_path, safety)
        print(f"当前库已另存：{safety}")
        try:
            _, _, cur_counts = verify(db_path)
            print("恢复前行数：" + ", ".join(f"{k}={v}" for k, v in cur_counts.items()))
        except sqlite3.DatabaseError as exc:
            print(f"恢复前读行数失败（库可能已损坏）：{exc}")

    # journal / wal 残留会让刚换进去的文件被旧日志回滚，必须先清
    for suffix in ("-journal", "-wal", "-shm"):
        sidecar = db_path.with_name(db_path.name + suffix)
        if sidecar.exists():
            sidecar.unlink()
            print(f"已清理旁文件：{sidecar.name}")

    shutil.copy2(snapshot, db_path)
    print(f"已用快照覆盖：{db_path}")

    ok, detail, counts = verify(db_path)
    if not ok:
        raise SystemExit(f"恢复后校验失败：{detail}（当前库已损坏，请回滚到上面那份安全副本）")
    print(f"恢复后 integrity_check：{detail}")
    print("恢复后行数：" + ", ".join(f"{k}={v}" for k, v in counts.items()))
    if counts != snap_counts:
        print(f"注意：行数与快照记录不一致（快照 {snap_counts}）", file=sys.stderr)
        sys.exit(2)
    print("行数与快照一致 ✓")


def main() -> None:
    parser = argparse.ArgumentParser(description="SQLite 一致性快照备份 / 恢复")
    parser.add_argument("--db", type=Path, default=None, help="库文件路径，默认读 DATABASE_URL")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR, help="快照目录，默认 backend/backups")
    parser.add_argument("--keep", type=int, default=7, help="保留最近 N 份，默认 7")
    parser.add_argument("--list", action="store_true", help="只列出已有快照")
    parser.add_argument("--restore", type=Path, default=None, help="用指定快照恢复")
    parser.add_argument("--no-verify", action="store_true", help="备份后跳过 integrity_check")
    args = parser.parse_args()

    if args.keep < 1:
        raise SystemExit("--keep 至少为 1")

    out_dir = args.out_dir.resolve()
    db_path = (args.db or default_db_path()).resolve()

    if args.list:
        list_snapshots(out_dir)
        return

    if args.restore:
        restore(args.restore.resolve(), db_path)
        return

    print(f"源库：{db_path}")
    make_snapshot(db_path, out_dir, verify_after=not args.no_verify)
    removed = prune(out_dir, args.keep)
    for path in removed:
        print(f"清理旧快照：{path.name}")
    print(f"保留最近 {args.keep} 份，当前共 {len(list(out_dir.glob(SNAPSHOT_GLOB)))} 份")


if __name__ == "__main__":
    main()
