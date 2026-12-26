namespace SnackPedidos.Domain.Access;

public static class PasswordRules
{
    public const int MinLength = 8;
    public const int MaxLength = 128;

    // Raíces de las contraseñas más usadas en México y en el mundo. Se comparan sin números ni signos al final.
    private static readonly HashSet<string> CommonRoots = new(StringComparer.Ordinal)
    {
        "abcdefgh", "administrador", "admin", "alejandro", "alexander", "america", "amorcito", "angelito", "antojolisto",
        "asdfghjk", "asdfghjkl", "babygirl", "baseball", "bienvenido", "bienvenida", "butterfly", "cambiame", "caracola",
        "changeme", "chivas", "chocolate", "clave", "computadora", "computer", "contrasena", "contraseña", "corazon",
        "corazón", "cruzazul", "daniela", "dragon", "elote", "elotes", "estrella", "estrellita", "fernando", "football",
        "futbol", "gabriel", "guadalupe", "hermosa", "holahola", "iloveyou", "internet", "jesucristo", "jesus", "letmein",
        "liverpool", "manchester", "mariposa", "master", "mexico", "michelle", "minombre", "monterrey", "negocio",
        "passw0rd", "password", "pokemon", "princesa", "princess", "qwerty", "qwertyui", "qwertyuiop", "q1w2e3r4",
        "realmadrid", "secreto", "sebastian", "snack", "snacks", "starwars", "sunshine", "superman", "tequiero",
        "teamo", "teamomucho", "tienda", "tigres", "trustno", "usuario", "valentina", "veronica", "welcome", "whatever",
        "zxcvbnm", "1q2w3e4r", "1qaz2wsx",
    };

    /// <summary>Regresa el problema listo para mostrarse, o nulo si la contraseña sirve.</summary>
    public static string? FindProblem(string password, string username)
    {
        if (password.Length < MinLength)
        {
            return $"Usa {MinLength} caracteres o más.";
        }

        if (password.Length > MaxLength)
        {
            return $"Usa {MaxLength} caracteres o menos.";
        }

        var lower = password.ToLowerInvariant();
        if (username.Length >= 5 && lower.Contains(username, StringComparison.Ordinal))
        {
            return "No uses tu usuario como contraseña.";
        }

        var root = lower.TrimEnd("0123456789!¡¿?.,*#$@-_+ ".ToCharArray());
        var isEasy = IsDateOrPhone(lower) || CommonRoots.Contains(lower) || CommonRoots.Contains(root) || lower.Distinct().Count() <= 3;
        return isEasy ? "Es muy fácil de adivinar. Prueba con otra." : null;
    }

    private static bool IsDateOrPhone(string text) => text.Length <= 10 && text.All(char.IsAsciiDigit);
}
