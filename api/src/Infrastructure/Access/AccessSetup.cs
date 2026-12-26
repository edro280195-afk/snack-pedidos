using Microsoft.Extensions.DependencyInjection;

namespace SnackPedidos.Infrastructure.Access;

public static class AccessSetup
{
    public static IServiceCollection AddAccess(this IServiceCollection services, AccessKeys keys)
    {
        services.AddSingleton(keys);
        services.AddSingleton<CredentialService>();
        services.AddSingleton<SecretHasher>();
        services.AddSingleton<SecretBox>();
        services.AddSingleton<PasswordService>();
        services.AddSingleton<Memberships>();
        return services;
    }
}
