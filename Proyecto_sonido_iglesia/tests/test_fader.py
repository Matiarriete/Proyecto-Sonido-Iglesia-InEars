import math

import pytest

from mixer.fader import (
    MAX_DB,
    MIN_DB,
    clamp_db,
    db_to_fader,
    fader_to_db,
    format_db,
)


def test_anchors():
    assert fader_to_db(0.0) == -math.inf
    assert fader_to_db(0.25) == pytest.approx(-30.0)
    assert fader_to_db(0.5) == pytest.approx(-10.0)
    assert fader_to_db(0.75) == pytest.approx(0.0)
    assert fader_to_db(1.0) == pytest.approx(10.0)


def test_roundtrip_half_db_steps():
    for db in (-40.0, -20.0, -10.0, -6.0, -0.5, 0.0, 0.5, 3.0, 9.5):
        assert fader_to_db(db_to_fader(db)) == pytest.approx(db)


def test_clamp():
    assert clamp_db(-100) == MIN_DB
    assert clamp_db(100) == MAX_DB
    assert clamp_db(-0.5, -1.0, 0.0) == -0.5


def test_format():
    assert format_db(0.0) == "+0.0 dB"
    assert format_db(-math.inf) == "-inf dB"
