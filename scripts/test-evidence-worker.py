"""Offline tests of scanner reporting. No credentials, documents or network."""
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("scanner", Path(__file__).with_name("evidence-worker.py"))
scanner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(scanner)


class ScannerReporting(unittest.TestCase):
    def setUp(self):
        worker = patch.object(scanner, "Worker")
        preflight = patch.object(scanner, "preflight")
        self.worker = worker.start().return_value
        self.controls = preflight.start()
        self.addCleanup(worker.stop)
        self.addCleanup(preflight.stop)
        self.worker.pending.return_value = []
        self.worker.call.return_value = {"recorded": True}

    def test_empty_queue_still_requires_controls(self):
        scanner.main("--scan")
        self.controls.assert_called_once()
        self.worker.call.assert_called_once_with("complete")

    def test_failed_controls_cannot_report_a_completed_run(self):
        self.controls.side_effect = RuntimeError("controls")
        with self.assertRaises(RuntimeError):
            scanner.main("--scan")
        self.worker.pending.assert_not_called()
        self.worker.call.assert_not_called()

    def test_incomplete_pass_continues_but_cannot_report_success(self):
        self.worker.pending.return_value = [1, 2]
        self.worker.process.side_effect = [RuntimeError("incomplete"), True]
        with self.assertRaisesRegex(RuntimeError, "incomplete"):
            scanner.main("--scan")
        self.assertEqual(self.worker.process.call_count, 2)
        self.worker.call.assert_not_called()

    def test_blocked_file_is_a_completed_check(self):
        self.worker.pending.return_value = [1]
        self.worker.process.return_value = False
        scanner.main("--scan")
        self.worker.call.assert_called_once_with("complete")

    def test_missing_confirmation_fails_the_job(self):
        self.worker.call.return_value = {}
        with self.assertRaisesRegex(RuntimeError, "heartbeat"):
            scanner.main("--scan")


if __name__ == "__main__":
    unittest.main()
