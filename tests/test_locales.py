import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class LocaleTests(unittest.TestCase):
    def test_matching_message_keys_and_parameters(self):
        def read(language):
            source = (ROOT / f'static/locales/{language}.js').read_text(encoding='utf-8')
            return json.loads(source.split('export default ', 1)[1].rstrip(';\n'))

        polish, english = read('pl'), read('en')
        self.assertEqual(set(polish), set(english))
        for key in polish:
            with self.subTest(key=key):
                self.assertTrue(polish[key])
                self.assertTrue(english[key])
                self.assertEqual(sorted(re.findall(r'\{\w+\}', polish[key])),
                                 sorted(re.findall(r'\{\w+\}', english[key])))


if __name__ == '__main__':
    unittest.main()
