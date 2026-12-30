import uuid

from sqlalchemy.orm import sessionmaker

from db import SessionLocal
from Models import DBUser


def init_admin(target_engine=None) -> None:
    """Crea el técnico administrador inicial (`admin` / PIN `1234`) si no existe."""
    from auth import hash_pin

    if target_engine is not None:
        factory = sessionmaker(autocommit=False, autoflush=False, bind=target_engine)
        db = factory()
    else:
        db = SessionLocal()

    try:
        admin = db.query(DBUser).filter(DBUser.name == "admin").first()
        if not admin:
            admin = DBUser(
                id="usr-" + uuid.uuid4().hex[:10],
                name="admin",
                isActive=True,
                role="TECNICO",
                pin=hash_pin("1234"),
            )
            db.add(admin)
            db.commit()
        elif admin.role == "tecnico":
            admin.role = "TECNICO"
            db.commit()
    finally:
        db.close()
