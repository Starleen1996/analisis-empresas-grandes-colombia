> Documento técnico de la limpieza. Volver al [README principal](../README.md).

# Limpieza de datos: 10.000 empresas más grandes de Colombia (2021–2025)

## Descripción del dataset

| Atributo | Valor |
|---|---|
| Archivo fuente | `EMPRESAS_GRANDES_COLOMBIA.csv` |
| Registros | 50.000 (10.000 empresas por año de corte, 2021–2025) |
| Empresas únicas (NIT) | 15.032 |
| Columnas originales | 14 |
| Unidad de las cifras financieras | **Billones de pesos colombianos (COP)**, con 2 decimales |
| Fuente de supervisión | Supersociedades, Supersalud, Supertransporte, Supervigilancia, Superservicios, Superfinanciera |

## Archivos del proyecto

| Archivo | Contenido |
|---|---|
| [`notebooks/01_limpieza_empresas_grandes_colombia.ipynb`](../notebooks/01_limpieza_empresas_grandes_colombia.ipynb) | Notebook de Google Colab: Parte 1, limpieza comentada y justificada; Parte 2, 8 preguntas con gráfico y conclusión |
| [`datos/limpio/empresas_grandes_colombia_limpio.csv`](../datos/limpio/empresas_grandes_colombia_limpio.csv) | Base limpia: 50.000 filas × 41 columnas (se genera al ejecutar el notebook) |
| [`datos/limpio/diccionario_datos.csv`](../datos/limpio/diccionario_datos.csv) | Descripción y tipo de cada columna de la base limpia |
| [`datos/limpio/registro_limpieza.csv`](../datos/limpio/registro_limpieza.csv) | Trazabilidad: cada acción de limpieza y cuántos registros afectó |

**Cómo ejecutarlo:** abre el notebook en Google Colab, ejecuta todas las celdas y sube `EMPRESAS_GRANDES_COLOMBIA.csv` cuando aparezca el cuadro de carga.

---

## Diagnóstico inicial

| Revisión | Resultado |
|---|---|
| Valores nulos | 0 en las 14 columnas |
| Filas duplicadas | 0 |
| Duplicados NIT + año | 0 |
| Cifras financieras | Guardadas como texto con formato moneda (`"$ 100.59"`, `"-$ 0.82"`) |
| NIT, año, CIIU | Con coma de miles (`"899,999,068"`, `"2,025"`, `"4,661"`) |
| Departamentos | 39 valores, con duplicados y ciudades mezcladas |
| Ciudades | 456 valores, con duplicados por tildes |
| Regiones | 10 valores, inconsistentes entre sí |
| **Precisión** | **El 70,3 % de las ganancias aparece como 0,00 por redondeo** |

---

## Justificación de los métodos de limpieza

### Principio general

El método se elige según el **tipo de variable** (numérica o categórica) y su **distribución**. En ningún caso se inventan datos financieros de empresas reales.

### Evidencia de la distribución (datos originales)

| Variable | Media | Mediana | Media / Mediana | Asimetría (skew) | % ceros |
|---|---|---|---|---|---|
| Ingresos operacionales | 0,171 | 0,050 | 3,4× | 68,0 | 0 % |
| Ganancia (pérdida) | 0,013 | 0,000 | — | 81,7 | 70,3 % |
| Total activos | 0,226 | 0,040 | 5,6× | 62,6 | 2,9 % |

Una asimetría mayor a 1 ya indica una distribución sesgada. Aquí está entre 60 y 80, con **asimetría positiva extrema**: pocas empresas gigantes (Ecopetrol, EPM, Terpel) y miles de empresas mucho más pequeñas.

### Media, mediana o moda: qué se usó y por qué

| Situación | Método | Justificación |
|---|---|---|
| Valores nulos | **Ninguno** | No hay nulos, así que no hay nada que imputar |
| Ceros por redondeo en cifras financieras (numéricas continuas) | **No se imputan; se marcan con flag** | El valor real está entre −5.000 y +5.000 millones de COP, pero se desconoce. La **media** no sirve porque las gigantes la inflan entre 3 y 6 veces la mediana, así que se asignarían utilidades irreales. La **mediana** de la ganancia es 0, por lo que no corrige nada; y la de otros grupos daría un valor positivo a empresas que pueden estar en pérdida. Cualquiera de las dos inventaría estados financieros |
| Indicadores no calculables (margen, ROA, ROE con cifras redondeadas) | **`NaN`** (no 0) | El `NaN` queda fuera de promedios y modelos. Un 0 % falso subestimaría la rentabilidad de cada sector |
| Región por departamento (categórica nominal) | **Moda** por departamento, sin contar `OTROS` | En variables categóricas no existen media ni mediana. La moda refleja cómo la propia fuente clasifica cada departamento, así que la corrección se basa en los datos |
| Razón social por NIT (categórica que cambia en el tiempo) | **Valor más reciente** (no la moda) | Los cambios de nombre (S.A. → S.A.S., fusiones) son hechos legales. El nombre vigente es el último; la moda podría devolver un nombre que ya no existe |
| Macrosector o región que cambian por NIT | **Se marcan, no se corrigen** | Pueden ser cambios reales (traslado de domicilio, cambio de actividad). Imponer la moda borraría información verdadera |

### Medidas robustas para variables asimétricas

| Decisión | Justificación |
|---|---|
| Usar la **mediana** (no la media) para resumir por sector o región | Con asimetría de 60 a 80, la media representa a las gigantes y no a la empresa típica |
| Detectar atípicos con **IQR** (cuartiles) y no con z-score | El z-score se basa en la media y la desviación estándar, que las propias gigantes distorsionan. Los cuartiles no se mueven con los extremos |
| Aplicar el IQR sobre **log10(ingresos)** | El logaritmo vuelve la distribución casi simétrica. Sin él, el IQR marcaría como atípicas a miles de empresas grandes que son normales |
| **No eliminar** atípicos | Son empresas reales y las más relevantes de un ranking de empresas grandes. Se marcan para analizarlas aparte |
| Usar un **flag de confiabilidad** en lugar de eliminar filas | Eliminar los ceros borraría el 70 % de la base y sesgaría el análisis. Con el flag, cada pregunta decide qué subconjunto usar |

---

## Proceso de limpieza paso a paso

### Paso 2. Renombrar columnas

Los nombres originales (`GANANCIA (PÉRDIDA)`, `Año de Corte`) se pasaron a `snake_case` sin tildes ni paréntesis. Las cifras financieras llevan el sufijo `_billones` para dejar explícita la unidad.

### Paso 3. Convertir cifras financieras a número

Se eliminaron `$`, los espacios y la coma de miles; se conservó el signo negativo y se convirtió a `float`. **Resultado:** las 5 columnas se convirtieron y ningún valor quedó sin convertir.

### Paso 4. Convertir NIT, año y CIIU

| Columna | Antes | Después | Por qué |
|---|---|---|---|
| `nit` | `"899,999,068"` | `"899999068"` (texto) | Es un identificador, no una cantidad: no se suma ni se promedia |
| `anio` | `"2,025"` | `2025` (entero) | Permite ordenar y calcular variaciones entre años |
| `ciiu` | `"610"` | `"0610"` | El CIIU Rev. 4 tiene 4 dígitos y se había perdido el cero inicial (**3.092 registros**) |

Además se derivaron `ciiu_division` (2 dígitos) y `ciiu_seccion` (A–U, según la tabla del DANE), que permiten agrupar con más detalle que el macrosector.

### Paso 5. Normalizar textos

Todo se pasó a mayúsculas, se quitaron tildes y diéresis (**conservando la Ñ**) y se eliminaron los espacios sobrantes. Así se evita que el mismo valor cuente como dos categorías.

| Columna | Registros modificados |
|---|---|
| `razon_social` | 1.738 |
| `ciudad` | 2.169 |
| `macrosector` | 3.854 (`CONSTRUCCIÓN` → `CONSTRUCCION`) |

### Paso 6. Corregir departamentos (39 → 33)

| Problema | Corrección | Registros |
|---|---|---|
| Departamento y ciudad invertidos | `MONTERIA` / `CORDOBA` → `CORDOBA` / `MONTERIA` | 2 |
| Ciudad registrada como departamento | `ARMENIA` → `QUINDIO`, `VALLEDUPAR` → `CESAR` | 2 |
| Variantes de nombre | `VALLE` → `VALLE DEL CAUCA`, `GUAJIRA` → `LA GUAJIRA`, `NARINO` → `NARIÑO` | 3.629 |

El resultado son 33 departamentos (32 + Bogotá D.C.).

### Paso 7. Corregir ciudades (456 → 383)

- Al quitar las tildes se unieron 73 ciudades duplicadas (`APARTADÓ` y `APARTADO`, `ITAGÜI` e `ITAGUI`, etc.).
- `BOGOTA, D.C.` → `BOGOTA D.C.` (19.755 registros).
- 11 registros con ciudad = `ANTIOQUIA` **se marcaron** (`flag_ciudad_ambigua`) y no se modificaron, porque no hay forma de saber el municipio real.

### Paso 8. Unificar regiones (10 → 9)

La región original era inconsistente: `REGIÓN CARIBE` y `COSTA ATLÁNTICA` se usaban para los mismos departamentos, y muchas empresas de Huila, Tolima, Meta o Casanare aparecían como `OTROS`. La región **se recalculó desde el departamento** con una tabla fija construida con la moda de cada departamento (sin contar `OTROS`). Se modificaron **2.532 registros**, y la región original se conservó en `region_original` como trazabilidad.

### Paso 9. Consistencia por NIT entre años

| Revisión | Resultado | Acción |
|---|---|---|
| NIT con más de una razón social | 3.707 NIT | Se creó `razon_social_actual` con el nombre del año más reciente |
| NIT que cambian de macrosector | 400 NIT (1.694 registros) | Se marcaron en `flag_cambio_macrosector` |
| NIT que cambian de región (ya corregida) | 167 NIT (684 registros) | Se marcaron en `flag_cambio_region` |

### Paso 10. Validar la ecuación contable

Activos = Pasivos + Patrimonio, con una tolerancia de 0,02 por redondeo. **Resultado: 0 inconsistencias.** Esto confirma que las cifras son internamente coherentes.

### Paso 11. Marcar problemas de precisión

| Variable | Registros en 0,00 por redondeo |
|---|---|
| Ganancia | 35.167 (70,3 %) |
| Patrimonio | 9.765 |
| Pasivos | 7.402 |
| Activos | 1.429 |

`ratios_confiables = True` cuando los **ingresos y los activos son ≥ 0,5 billones**. A partir de ese tamaño, el error máximo del margen por redondeo es de ±1 punto porcentual.

**Resultado:** 1.809 registros cumplen la condición. Son solo el 3,6 % de las filas, pero suman el **50,7 % de los ingresos totales**. El umbral es un parámetro (`UMBRAL_CONFIABLE`) que se puede ajustar.

> **Limitación:** para medir la rentabilidad de las empresas medianas del ranking, hay que conseguir la fuente en millones de COP y volver a ejecutar el notebook.

### Paso 12. Indicadores financieros

| Indicador | Fórmula | Condición | Registros calculados |
|---|---|---|---|
| `margen_neto` | ganancia / ingresos | `ratios_confiables` | 1.809 |
| `roa` | ganancia / activos | `ratios_confiables` | 1.809 |
| `roe` | ganancia / patrimonio | `ratios_confiables` y patrimonio > 0 | 1.757 |
| `endeudamiento` | pasivos / activos | activos > 0 | 48.571 |
| `tiene_perdida` | ganancia < 0 | — | 2.150 con pérdida detectable |
| `patrimonio_negativo` | patrimonio < 0 | — | 780 |

`tiene_perdida` y `patrimonio_negativo` **subestiman** los casos reales, porque no detectan valores negativos menores a 5.000 millones de COP.

### Paso 13. Variables de evolución

| Variable | Descripción |
|---|---|
| `anios_en_top` | Años (1–5) en que la empresa aparece en el top 10.000 |
| `en_los_5_anios` | Panel balanceado: 5.917 empresas (29.585 registros) |
| `ranking_ingresos` | Posición dentro de su año (los empates por redondeo se resuelven con `method="min"`) |
| `crecimiento_ingresos` | Variación frente al año inmediatamente anterior, solo si los ingresos previos son ≥ 0,5. Así se evitan crecimientos falsos del +100 % causados por el redondeo (2.015 registros) |

### Paso 14. Valores atípicos

| Regla | Registros marcados |
|---|---|
| Ingresos > Q3 + 1,5 × IQR sobre log10, por año (`flag_atipico_ingresos`) | 1.818 |
| \|Margen\| > 100 %, \|ROE\| > 200 % o endeudamiento > 1,5 (`flag_ratio_extremo`) | 305 |

Los atípicos **no se eliminaron**: solo se marcaron.

---

## Resumen antes y después

| Indicador | Antes | Después |
|---|---|---|
| Filas | 50.000 | 50.000 (no se eliminó ninguna) |
| Columnas | 14 | 41 |
| Departamentos únicos | 39 | 33 |
| Ciudades únicas | 456 | 383 |
| Regiones únicas | 10 | 9 |
| Columnas financieras numéricas | 0 | 5 |
| Registros con ratios confiables | — | 1.809 |

## Preguntas, gráficos y conclusiones (Parte 2 del notebook)

**Criterios:** las preguntas de tamaño, ubicación y evolución usan toda la base, porque las sumas y los conteos no se distorsionan con el redondeo. Las de rentabilidad y endeudamiento usan `ratios_confiables` y la mediana. Las de un solo año usan 2025. Las comparaciones entre categorías se muestran con barras horizontales ordenadas, y la evolución en el tiempo con líneas, con un color fijo por sector.

| # | Pregunta | Gráfico | Conclusión |
|---|---|---|---|
| 1 | ¿Qué macrosectores concentran los ingresos? | Barras horizontales (2025) | Comercio (35 %), Servicios (26 %) y Manufactura (23 %) generan el 84 % de los ~1.853 billones de COP |
| 2 | ¿Dónde se ubican las grandes empresas? | Barras horizontales por región (2025) | Bogotá–Cundinamarca (48 %) y Antioquia (19 %) reúnen dos de cada tres grandes empresas; Centro-Sur y Llanos no llegan al 2 % |
| 3 | ¿Qué tan concentrados están los ingresos? | Barras de participación acumulada (top 10/100/1.000/5.000) | Las 10 primeras generan el 15 %, las 100 primeras el 33 % y las 1.000 primeras el 66 % |
| 4 | ¿Cuáles son las 10 empresas más grandes? | Barras horizontales | Ecopetrol (100,6 billones) ingresa casi 4 veces más que Terpel (26,4); el resto son comercio, refinación, servicios públicos, telecomunicaciones y aviación |
| 5 | ¿Cómo evolucionaron los ingresos 2021–2025? | Líneas por macrosector | +42 % nominal en el total. Construcción (+87 %) y Comercio (+60 %) crecen; Minería tiene su pico en 2022 y cae hasta 2025 |
| 6 | ¿Qué sectores son más rentables? | Barras del margen neto mediano | Minería 17,6 %, Construcción 9,8 %, Servicios 8,8 %; Comercio tiene el menor margen (2,1 %) y gana por volumen |
| 7 | ¿Qué sectores están más endeudados? | Barras del endeudamiento mediano | Construcción (67 %) y Comercio (64 %) son los más apalancados; Minería el menos (38 %) |
| 8 | ¿Cuántas empresas reportan pérdidas? | Línea por año + barras por sector | Las pérdidas pasan de 3,0 % (2021) a 5,2 % (2024) y bajan a 4,2 % en 2025; Minería tiene la mayor proporción (18,6 %) |

**Limitaciones de las conclusiones:** los valores son nominales (incluyen inflación); la composición del top 10.000 cambia cada año; las conclusiones de rentabilidad aplican solo a las empresas con ingresos y activos ≥ 0,5 billones; y las pérdidas menores a 5.000 millones de COP no se detectan.

---

## Reglas de uso de la base limpia

1. **Rentabilidad** (margen, ROA, ROE): filtrar `ratios_confiables == True`.
2. **Crecimiento y evolución**: usar `en_los_5_anios == True` (panel balanceado).
3. **Resúmenes por grupo**: usar la **mediana**, no la media.
4. **Gráficos de montos**: usar escala logarítmica o `log10_ingresos`.
5. **Conteos y distribución geográfica o sectorial**: se puede usar la base completa.
6. **Abrir en Excel con configuración regional de Colombia**: importar desde *Datos → Desde texto/CSV* con el punto como separador decimal.
