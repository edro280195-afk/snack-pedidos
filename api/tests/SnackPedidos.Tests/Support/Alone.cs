namespace SnackPedidos.Tests.Support;

/// <summary>Pruebas que tocan todos los negocios de la base: corren cuando ya terminaron las demás.</summary>
[CollectionDefinition(nameof(Alone), DisableParallelization = true)]
public sealed class Alone;
