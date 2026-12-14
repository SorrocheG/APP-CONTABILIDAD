# Mis Finanzas

App web para llevar las finanzas personales: cargás tus **ingresos** y tus **gastos**, cada uno con su
**categoría**, y la app te muestra en qué se va la plata y cuánto te queda para ahorrar cada mes.

Pensada para el celular: barra de navegación abajo, formulario como hoja que sube desde abajo
(se cierra deslizándola), categorías con íconos para elegir con un toque y cambio de mes deslizando
a los costados. Se puede **instalar como app** y funciona **sin conexión**.

## Qué hace

- **Cargar movimientos**: botón `+`, elegís Gasto o Ingreso, monto, categoría, fecha y una descripción opcional.
  El monto se puede escribir como `15000`, `15.000` o `15.000,50`.
- **Resumen del mes**: ingresos, gastos, ahorro y qué porcentaje de tus ingresos representa cada uno.
- **¿En qué gastaste?**: gráfico y lista por categoría. Tocando una categoría ves el detalle de sus movimientos.
- **Meta de ahorro**: definís cuánto querés ahorrar por mes (en *Ajustes*) y ves cuánto te falta.
- **Topes por categoría**: en *Categorías* le ponés un tope mensual a cada gasto y el resumen te avisa si te pasás.
- **Para afinar**: sugerencias automáticas (mayor gasto, categorías que subieron respecto al mes anterior,
  cuánto recortar para llegar a la meta).
- **Evolución**: ingresos, gastos y ahorro de los últimos 6 meses.
- **Categorías editables**: nombre, color, agregar y eliminar.
- **Respaldo**: descargar y restaurar todos los datos (JSON) y exportar los movimientos a Excel (CSV).

## Dónde se guardan los datos

En el navegador del dispositivo donde usás la app (`localStorage`). No se envían a ningún servidor.
Si borrás los datos del navegador o cambiás de dispositivo, usá **Ajustes → Descargar respaldo / Restaurar respaldo**.

## Usarla

Es una página estática (HTML, CSS y JavaScript, sin dependencias). La forma más simple de usarla desde el
celular y la computadora es publicarla con **GitHub Pages**: en el repositorio, *Settings → Pages →
Deploy from a branch → `main` / root*. Quedará en `https://<usuario>.github.io/APP-CONTABILIDAD/`.

Para instalarla en el celular: en Android (Chrome) menú ⋮ → *Instalar app* / *Agregar a la pantalla principal*;
en iPhone (Safari) Compartir → *Agregar a inicio*.

Para probarla localmente (requiere Node.js):

```
npm start   # abre en http://localhost:5173
npm test    # pruebas de los cálculos
```

## Estructura

| Archivo | Qué contiene |
| --- | --- |
| `index.html` | Página y formulario de carga |
| `styles.css` | Estilos (pensados primero para celular) |
| `js/app.js` | Pantallas: Resumen, Movimientos, Categorías, Ajustes |
| `js/calc.js` | Cálculos: totales, gastos por categoría, evolución, comparación entre meses |
| `js/store.js` | Guardado en el navegador, categorías iniciales, validación de respaldos |
| `js/format.js` | Formato de montos y fechas |
| `tests/` | Pruebas (`node --test`) |
