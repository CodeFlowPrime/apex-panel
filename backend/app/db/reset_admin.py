import sys
import argparse
from app.db.session import SessionLocal
from app.db.models import Reseller
from app.core.security import get_password_hash

def main():
    parser = argparse.ArgumentParser(description="Reset ApexPanel SuperAdmin credentials")
    parser.add_argument("--username", type=str, help="New username for SuperAdmin")
    parser.add_argument("--password", type=str, help="New password for SuperAdmin")
    args = parser.parse_args()

    if not args.username and not args.password:
        print("Error: Please provide --username or --password (or both)")
        sys.exit(1)

    db = SessionLocal()
    try:
        # Get the superadmin user
        superadmin = db.query(Reseller).filter(Reseller.is_superadmin == True).first()
        if not superadmin:
            print("Error: No SuperAdmin user found in database.")
            sys.exit(1)

        if args.username:
            # Check if username is taken
            clash = db.query(Reseller).filter(Reseller.username == args.username, Reseller.id != superadmin.id).first()
            if clash:
                print(f"Error: Username '{args.username}' is already taken by another user.")
                sys.exit(1)
            superadmin.username = args.username

        if args.password:
            superadmin.hashed_password = get_password_hash(args.password)

        db.commit()
        print("--------------------------------------------------")
        print("SUCCESS: SuperAdmin credentials updated successfully!")
        print(f"Username: {superadmin.username}")
        if args.password:
            print(f"Password: [UPDATED]")
        print("--------------------------------------------------")
    except Exception as e:
        db.rollback()
        print(f"Error resetting SuperAdmin credentials: {e}")
        sys.exit(1)
    finally:
        db.close()

if __name__ == "__main__":
    main()
