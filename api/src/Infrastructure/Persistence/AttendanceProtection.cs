using Microsoft.EntityFrameworkCore.Migrations;

namespace SnackPedidos.Infrastructure.Persistence;

/// <summary>
/// Las horas de una persona son su dinero: la app no puede borrar una asistencia ni tocar lo que quedó escrito de una
/// corrección.
/// </summary>
public static class AttendanceProtection
{
    public static void Add(MigrationBuilder migration)
    {
        migration.Sql($"REVOKE DELETE ON attendance FROM {RowSecurity.RuntimeRole};");
        migration.Sql($"REVOKE UPDATE, DELETE ON attendance_correction FROM {RowSecurity.RuntimeRole};");
    }

    public static void Remove(MigrationBuilder migration)
    {
        migration.Sql($"GRANT DELETE ON attendance TO {RowSecurity.RuntimeRole};");
        migration.Sql($"GRANT UPDATE, DELETE ON attendance_correction TO {RowSecurity.RuntimeRole};");
    }
}
