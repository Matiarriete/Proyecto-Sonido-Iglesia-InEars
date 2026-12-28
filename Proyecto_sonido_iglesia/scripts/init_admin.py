from db import SessionLocal
from Models import DBUser
import uuid

def init_admin():
    db = SessionLocal()
    if not db.query(DBUser).filter(DBUser.name == 'admin').first():
        admin = DBUser(
            id='usr-' + uuid.uuid4().hex[:10],
            name='admin',
            isActive=True,
            role='tecnico',
            pin='1234'
        )
        db.add(admin)
        db.commit()
    db.close()
