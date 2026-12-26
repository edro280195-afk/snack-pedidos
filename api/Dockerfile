FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
WORKDIR /source

# Primero solo lo que define los paquetes: así Docker reutiliza la descarga mientras no cambien.
COPY global.json Directory.Build.props Directory.Packages.props .editorconfig ./
COPY src/Domain/*.csproj src/Domain/
COPY src/Infrastructure/*.csproj src/Infrastructure/
COPY src/Api/*.csproj src/Api/
RUN dotnet restore src/Api/SnackPedidos.Api.csproj

COPY src/ src/
RUN dotnet publish src/Api/SnackPedidos.Api.csproj -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:11.0
WORKDIR /app
COPY --from=build /app .
USER $APP_UID
ENV PORT=8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "SnackPedidos.Api.dll"]
