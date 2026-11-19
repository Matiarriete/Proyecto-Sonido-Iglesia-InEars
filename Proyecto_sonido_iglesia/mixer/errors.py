"""Errores específicos de la capa de mesa."""


class MixerError(Exception):
    """Error base de comunicación o ejecución contra la mesa."""


class MixerTimeout(MixerError):
    """La mesa no respondió a una consulta dentro del plazo."""


class MixerRejected(MixerError):
    """La mesa respondió con un valor inesperado o rechazó la operación."""
