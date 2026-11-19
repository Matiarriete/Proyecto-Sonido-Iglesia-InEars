import pytest

from mixer.errors import MixerTimeout
from mixer.fader import fader_to_db
from mixer.osc import decode_packet, encode_message
from mixer.registry import get_driver


def test_osc_roundtrip():
    packet = encode_message("/ch/01/mix/01/level", 0.75)
    message = decode_packet(packet)[0]
    assert message.address == "/ch/01/mix/01/level"
    assert message.args == (pytest.approx(0.75),)


def test_simulator_read_write_and_verify(simulator):
    driver = get_driver("127.0.0.1", simulator.port)
    assert driver.test_connection() >= 0

    driver.write_send_db(3, 2, -6.0)
    assert fader_to_db(driver.read_send(3, 2)) == pytest.approx(-6.0)

    driver.write_send_on(3, 2, False)
    assert driver.read_send_on(3, 2) is False
    driver.write_send_on(3, 2, True)
    assert driver.read_send_on(3, 2) is True


def test_timeout_on_unreachable_mixer():
    driver = get_driver("127.0.0.1", 1, timeout=0.15)
    with pytest.raises(MixerTimeout):
        driver.read_send(1, 1)
