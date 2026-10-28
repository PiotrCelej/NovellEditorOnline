import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class LocaleTests(unittest.TestCase):
    def test_matching_message_keys_and_parameters(self):
        def read(path):
            source = path.read_text(encoding='utf-8')
            pairs = json.loads(source.split('export default ', 1)[1].rstrip(';\n'),
                               object_pairs_hook=list)
            self.assertEqual(len(pairs), len(dict(pairs)), f'Duplicate keys in {path.name}')
            return dict(pairs)

        paths = sorted((ROOT / 'static/locales').glob('*.js'))
        self.assertTrue({'pl', 'en', 'de', 'fr', 'es'} <= {path.stem for path in paths})
        polish = read(ROOT / 'static/locales/pl.js')
        for path in paths:
            messages = read(path)
            with self.subTest(language=path.stem):
                self.assertEqual(set(polish), set(messages))
            for key in polish.keys() & messages.keys():
                with self.subTest(language=path.stem, key=key):
                    self.assertIsInstance(messages[key], str)
                    self.assertTrue(messages[key].strip())
                    self.assertEqual(sorted(re.findall(r'\{\w+\}', polish[key])),
                                     sorted(re.findall(r'\{\w+\}', messages[key])))


if __name__ == '__main__':
    unittest.main()
