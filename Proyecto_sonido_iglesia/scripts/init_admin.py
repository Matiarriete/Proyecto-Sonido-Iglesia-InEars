from db import SessionLocal
from Models import DBUser
import uuid

def init_admin():
    db = SessionLocal()
    try:
        admin = db.query(DBUser).filter(DBUser.name == 'admin').first()
        if not admin:
            admin = DBUser(
                id='usr-' + uuid.uuid4().hex[:10],
                name='admin',
                isActive=True,
                role='TECNICO',
                pin='1234'
            )
            db.add(admin)
            db.commit()
        elif admin.role == 'tecnico':
            admin.role = 'TECNICO'
            db.commit()
    finally:
        db.close()
