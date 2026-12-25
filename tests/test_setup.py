"""Run with python tests/test_setup.py from the Codeverse root."""

import tempfile
import sys
from pathlib import Path
from unittest import TestCase, main

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from setup_gmail import configure


class Setup(TestCase):
    def test_first_run_and_upgrade(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / ".env.example").write_text(
                "POSTGRES_PASSWORD=change-me\nAPP_SECRET=\nSMTP_HOST=mailpit\n"
            )
            env = root / ".env"
            configure(root, "sender@gmail.com", "abcd efgh ijkl mnop")
            first = env.read_text()
            self.assertNotIn("change-me", first)
            self.assertIn("SMTP_PASSWORD=abcdefghijklmnop", first)
            self.assertNotIn("mailpit", first)
            env.write_text(first + "GITHUB_CLIENT_ID=keep\n")
            configure(root, "next@gmail.com", "q" * 16)
            second = env.read_text()
            self.assertIn("GITHUB_CLIENT_ID=keep", second)
            self.assertNotIn("sender@gmail.com", second)
            for line in first.splitlines():
                if line.startswith(("POSTGRES_PASSWORD=", "APP_SECRET=")):
                    self.assertGreater(len(line.split("=")[1]), 30)
                    self.assertIn(line, second)
            with self.assertRaises(ValueError):
                configure(root, "sender@gmail.com", "invalid")
            self.assertEqual(env.read_text(), second)


if __name__ == "__main__":
    main()
