from pathlib import Path
import sys
import unittest


PROJECT_DIR = Path(__file__).resolve().parents[1] / "projects" / "video-downloader"
sys.path.insert(0, str(PROJECT_DIR))

if __name__ == "__main__":
    suite = unittest.defaultTestLoader.discover(
        str(PROJECT_DIR / "tests"), top_level_dir=str(PROJECT_DIR)
    )
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    sys.exit(not result.wasSuccessful())
