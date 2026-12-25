"""Codeverse 5.1 -> 6. Only paths in FILES may be updated. Python 3.9+."""
import argparse
import hashlib
import os
from pathlib import Path
import tempfile

HERE = Path(__file__).absolute().parent
ROOT = HERE.parent
FILES = {'api/app/accounts.py': ('13db53053db018669748165a4ea83867e7134f8b7fd9ca328a162eff5afbfd77', '818ce640e850e9505453a1488db09a5512d444e90a7f4bae54fa8ffe3cac11b7'),
 'api/app/hooks.py': ('c7b8430a8a6d1191bb6c4e7da74f2226385e04d49190454bc7d76653f5c8125c', '8ae2b182c9660b5f000d48d89a8775c19e92230858a85b4a603725513bb41048'),
 'api/app/ingest.py': ('4fda145da5a74315ed5b4d128a7131c3db92f46ce1e76e00483f69d50e4dbd63', '37c1ad469af93fd821b52d098e5d0e0dc13d201fa9220775e4fa5056b04b0284'),
 'api/app/lab6.py': (None, 'e0e46f8be834ec993e1e5c1653ceded522ce02f3abf5a98d1beae4f77e4b5ba2'),
 'api/app/mail.py': ('30f587706d9f6886eeb39609d0ca98a1766864ad647d5e6e90eed5bf41b9bee8', 'd56164f65c351f44ac18677ffdf1a13a1b75af65225d96ba6fb794b7af47f482'),
 'api/app/main.py': ('97911e191779dcf64ce74c17ec9ff67d540c759ff0c3b6dd832a949233b17ef5', '20566b2574afdda7e172ff786e7d2580a97b733115d4a93936b8e7293ebc6d23'),
 'api/app/metrics6.py': (None, '1d5c62c2cef844ffdc30c178357423347a7edb7428c0c826b1fdbe603cfd9ba4'),
 'api/app/profile6.py': (None, '7070826fd0adcbc24bd79ae82e7095b61ffba4a27d3d651d1bc439422bd184ec'),
 'api/app/security6.py': (None, '66959259f7d4fce2e43bab5b6ed2f0128121e605fe3d86655e180dff362a1666'),
 'api/app/v6db.py': (None, '19ea86e536befed17a569652de9697860f2aa46bfa392218e68d33249de8be87'),
 'api/requirements.txt': ('88287c65f14d6f3f1e354f5f5b30997b4b9bd8feb23e26849ae0f0f969e94ac7', '1482826a30688d92d3086bd57794876cba50cddbfb9d94290d834c4194707fa1'),
 'api/tests/test_app.py': ('7f3c92b330251482194a63dfa42109e9a82883a4fce2fe923a980c2f0e6314c0', '84a56d578b99c17631ab635a1090e85bd7270cc00940f388abbbe09fd982b8f9'),
 'api/tests/test_smtp.py': ('985dd25aa83f1eee31de65de80182aaf3d6193f1330d2bc36dd2702f7a2bd0cb', '8bcab55ec6f27e1610cd7a185c065e86053e26650cee42fef7396726ffad4f02'),
 'tests/browser.py': ('218617c5cd644d825f06b82c0d542510245d9d44dab677c12b727f1dd7e0104b', 'ede345ae1bae53b4c7c633046694600744ff3ed70d38722850309e56710fe9d6'),
 'tests/motion.py': ('ed3dcb5083d8cc0ecd484f5b399732dbb7cd9ec0e3406aaa15720485ed3fbcb8', 'f4f894a2f0ddde953b22c4788991bca62b87abd72cd068e9a909cab3110d33d3'),
 'web/app/globals.css': ('40d8c3bc49a62442c829dcab3e3fca6f28b5bd4e1989eca39abb31cebae35a1b', '1b8a7f584b6daeedcf5af76f39c93c0d9817a562abb2bf93dd660c6384eff6fd'),
 'web/app/identity.css': (None, '46e25c4402fa268f8dbaa21ab784db65c90906aeebdab4012a9b8dca677dd80a'),
 'web/app/page.tsx': ('9da0de03cfc4211d9d038c99a516db93fb46094e7fb8cc57db4097c3478b2426', 'bd9ee70b8b3acfbb8d06003162e211dbe7ff6a24456e509bb1dad4774bda7b78'),
 'web/components/Access.tsx': ('fc109cc5cc6067c929afc5cb9c2d3bb66da8f7accdb320bbaf2cdd639df00468',
                               'b322c5857907cc31284c990a6d337ce4bc605ac4bc53bcbe2d6e1c179a2da992'),
 'web/components/AccountControls.tsx': (None, 'f758ad17544d538b1d4229b641f106a20169aecacc1a1556fb1b3418e1c46fc9'),
 'web/components/Developer.tsx': (None, '5bc879eb3894d4bc92de386fc573dc863c51933ca03faf5dc6c50cf53017c11d'),
 'web/components/Identity.tsx': (None, 'c85336e6b93f638d31d24ab0f4c838ac16c9d85ea199683b5dee97a3f0956bd1'),
 'web/components/Practice.tsx': (None, 'd722b23b4936dc250e95d68275da9fdcfc7c7c122b28c2168faac67891c61512'),
 'web/components/RepositoryHub.tsx': (None, '38174337330b276bb65443ffd2325c3a60eca404bae685c4059d5de9c2db728c'),
 'web/components/Starmap.tsx': (None, '06dc29c0796acd48259e471d5158a09d8eb9abf31b2867b92e6588138bb9690a'),
 'web/components/Workspace.tsx': ('64bc64bdbb28ca43c999c9e5fa6bb4c7e6f1ca03bc841d81d5666486cb349028',
                                  '90eecbe096858c1d19a83535721875917039d9a0f03c469ce29ee6db045eadce'),
 'web/lib/api.ts': ('4a915b22d6b0107a072334936a405eb75f32fec8a6dcef00850220b92cd25db0', 'b1022c71fefa27d4f9e58c895c629d0d7b950bbad6a770d143807fe76edfc42c'),
 'web/lib/desk.ts': (None, '30f779a397cb75d3aaff8d02408d513a55c19ad50368d4c68a6028a3fd503ce4'),
 'web/preview/id.json': (None, 'e8266f75c0724d02be3703f8952d4b6b77bc76a57dff1c44f416768532cae7e0'),
 'web/preview/identity.ts': (None, '721ef57ff4d13fe0a46d39d460956dd4b380aa3d2db9261af51c4f488a80a797'),
 'web/preview/main.tsx': ('30ead27924da0587f95cd6b6808e651dc98b22787c55f9633991871eadd2b2c4', '19a1f55bbeda5f1af48e4d3177da1e6a7ee2c5d8b567a4e11228185b3fb73bda'),
 'web/preview/offline.ts': ('d597ad408465501a35882117a89d4a72b10a2653d8a75350dcbc00dfba00c443', 'd0646b59626654ec8b8b00de40e4be85b4d1698dfc995654bf38fe3624b087ee')}


def digest(data):
    return hashlib.sha256(data.replace(b"\r\n", b"\n")).hexdigest()


def check_path(path):
    while path != ROOT:
        if path.is_symlink() or (path.exists() and getattr(path.stat(), "st_file_attributes", 0) & 1024):
            raise SystemExit("Link or reparse point refused: " + str(path))
        path = path.parent


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        temp.write(data)
    try:
        if path.exists():
            os.chmod(temp.name, path.stat().st_mode & 0o777)
        else:
            os.chmod(temp.name, 0o644)
        os.replace(temp.name, path)
    finally:
        Path(temp.name).unlink(missing_ok=True)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="show plan only")
    parser.add_argument("--undo", action="store_true", help="restore the source files changed on this computer")
    args=parser.parse_args()
    if not all((ROOT/p).is_file() for p in ("compose.yaml","web/package.json","api/app/main.py")):
        raise SystemExit("Move V6-Update beside compose.yaml, inside the existing project.")
    backup=HERE/"originals"
    plan=[]
    conflicts=[]
    for rel,(old,new) in FILES.items():
        dest=ROOT/rel
        source=HERE/"payload"/rel
        original=backup/rel
        marker=backup/(rel+".added")
        for path in (dest,source,original,marker):
            check_path(path)
            if path.exists() and not path.is_file():
                raise SystemExit("Expected a file: "+str(path))
        data=source.read_bytes()
        if digest(data)!=new:
            raise SystemExit("Incomplete or altered update payload: "+rel)
        current=dest.read_bytes() if dest.exists() else None
        actual=digest(current) if current is not None else None
        if original.exists() and digest(original.read_bytes())!=old:
            raise SystemExit("Backup mismatch: "+rel)
        if args.undo:
            if not (original.exists() if old else marker.exists()):
                continue
            if actual==old:
                continue
            if actual!=new:
                conflicts.append(rel)
                continue
            data=original.read_bytes() if old else None
        elif actual==new:
            continue
        elif actual!=old:
            conflicts.append(rel)
            continue
        plan.append((rel,dest,current,data))
    if conflicts:
        print("No changes made. Review these local differences:")
        for rel in conflicts:
            print("  "+rel)
        raise SystemExit("Keep your local changes. See README.md for the merge procedure.")
    print(str(len(plan))+" file(s) to "+("restore" if args.undo else "update"))
    for rel,_,_,_ in plan:
        print("  "+rel)
    if args.check or not plan:
        return
    if not args.undo:
        for rel,_,before,_ in plan:
            if before is None:
                write(backup/(rel+".added"),b"added by V6\n")
            else:
                write(backup/rel,before)
    done=[]
    try:
        for rel,dest,before,after in plan:
            check_path(dest)
            if (dest.read_bytes() if dest.exists() else None)!=before:
                raise RuntimeError("File changed during update: "+rel)
            if after is None:
                dest.unlink()
            else:
                write(dest,after)
            done.append((dest,before))
    except BaseException:
        for dest,before in reversed(done):
            if before is None:
                dest.unlink(missing_ok=True)
            else:
                write(dest,before)
        raise
    print("Source files restored." if args.undo else "Update applied. Original files are in V6-Update/originals.")
    print("Rebuild from the existing project root: docker compose up -d --build --wait web")


if __name__ == "__main__":
    main()
