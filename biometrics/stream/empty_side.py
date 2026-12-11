"""
Tells the live stream when capacitance shows that nobody is on a side.

The piezo sensors feel movement through the mattress, so one sleeper can push both sides over the
presence threshold. Capacitance only rises under a body.
"""
import time
from typing import Optional

from cap_data import load_baseline
from capacitance import LEGACY_CAP_FORMAT
from data_types import Side
from get_logger import get_logger

logger = get_logger()

BASELINE_RELOAD_SECONDS = 600  # calibration rewrites the baseline daily
MAX_READING_AGE_SECONDS = 10   # readings arrive twice a second


class EmptySideCheck:
    def __init__(self, side: Side):
        self.side = side
        self.empty_below: Optional[float] = None
        self.baseline_loaded_at: Optional[float] = None

    def _refresh_baseline(self):
        now = time.monotonic()
        if self.baseline_loaded_at is not None and now - self.baseline_loaded_at < BASELINE_RELOAD_SECONDS:
            return
        self.baseline_loaded_at = now
        try:
            center = load_baseline(self.side)[f'{self.side}_cen']['mean']
            self.empty_below = center + LEGACY_CAP_FORMAT.empty_center_margin
        except (OSError, ValueError) as error:
            # Not calibrated yet, or calibrated in a format without a verified margin.
            self.empty_below = None
            logger.warning(f'No empty-bed check on the {self.side} side: {error}')

    def is_empty(self, capacitance: Optional[dict], epoch: int) -> bool:
        """True only when a fresh, good reading says empty; anything uncertain leaves presence to the piezo."""
        self._refresh_baseline()
        if capacitance is None or self.empty_below is None:
            return False
        if abs(epoch - capacitance['ts']) > MAX_READING_AGE_SECONDS:
            return False
        channel = capacitance.get(self.side)
        if not isinstance(channel, dict) or channel.get('status') != 'good':
            return False
        center = channel.get('cen')
        return isinstance(center, (int, float)) and center < self.empty_below
