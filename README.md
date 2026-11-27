# Vender no es ganar

### Análisis de las 10.000 empresas más grandes de Colombia, 2021–2025

![Python](https://img.shields.io/badge/Python-pandas%20%7C%20matplotlib-1d3f66)
![Google Colab](https://img.shields.io/badge/Google%20Colab-notebooks-2c62a8)
![JavaScript](https://img.shields.io/badge/HTML%20%7C%20CSS%20%7C%20JS-aplicaci%C3%B3n%20web-6f97cf)
![Power BI](https://img.shields.io/badge/Power%20BI-modelo%20estrella-c99a2e)
![Datos](https://img.shields.io/badge/datos-50.000%20registros-0f2742)

**[Ver la aplicación en vivo](https://starleen1996.github.io/analisis-empresas-grandes-colombia/)** · **[Leer el informe ejecutivo (PDF)](informe/informe_ejecutivo_empresas_colombia.pdf)** · **[Documentación de la limpieza](documentacion/limpieza_de_datos.md)**

![Aplicación: los tres módulos del análisis](img/01_inicio_tres_modulos.png)

---

## La historia en una frase

Comercio genera **el 34,6 % de los ingresos** de las grandes empresas del país, pero se queda con **solo el 12,5 % de las ganancias**. Servicios, con menos ventas, se lleva **más de la mitad**. En Colombia, vender mucho no es lo mismo que ganar.

---

## 1. El reto

Cada año, las superintendencias de Colombia publican el ranking de las 10.000 empresas más grandes del país. Son datos abiertos, pero difíciles de usar tal como vienen: cifras guardadas como texto, departamentos y ciudades escritos de varias formas, regiones inconsistentes y miles de ganancias que aparecen en cero por redondeo.

**La pregunta del proyecto:** ¿qué hay detrás del tamaño de las grandes empresas colombianas? ¿Quién concentra la economía, qué sectores son realmente rentables, dónde está el riesgo y qué decisiones se pueden tomar con esa información?

## 2. Los datos

| | |
|---|---|
| **Fuente** | Supersociedades, Supersalud, Supertransporte, Supervigilancia, Superservicios y Superfinanciera |
| **Periodo** | 2021–2025 (5 años de corte) |
| **Registros** | 50.000 (10.000 empresas por año) |
| **Empresas distintas** | 15.032 NIT |
| **Columnas** | 14 en la base original → 41 en la base limpia |
| **Unidad** | Billones de pesos colombianos (COP), valores nominales |

- Base original: [`datos/original/EMPRESAS_GRANDES_COLOMBIA.csv`](datos/original/EMPRESAS_GRANDES_COLOMBIA.csv)
- Base limpia: [`datos/limpio/empresas_grandes_colombia_limpio.csv`](datos/limpio/empresas_grandes_colombia_limpio.csv)
- Diccionario de datos: [`datos/limpio/diccionario_datos.csv`](datos/limpio/diccionario_datos.csv)
- Registro de limpieza (trazabilidad de cada paso): [`datos/limpio/registro_limpieza.csv`](datos/limpio/registro_limpieza.csv)

## 3. La limpieza: hacer confiables los datos sin inventarlos

La regla principal fue **no inventar cifras de empresas reales**. En lugar de borrar o imputar, cada problema quedó corregido con una regla explícita o marcado con una bandera.

| Problema encontrado | Qué se hizo |
|---|---|
| Cifras financieras como texto (`"$ 100.59"`) | Conversión a número |
| 39 nombres de departamento con duplicados y ciudades mezcladas | Normalización a 33 departamentos con una tabla fija y trazable |
| 456 ciudades con variaciones de tildes | Normalización a 383 ciudades |
| Regiones inconsistentes entre sí | Región recalculada desde el departamento |
| El 70,3 % de las ganancias aparece como 0,00 por redondeo | Banderas de precisión e indicadores calculados solo cuando son confiables |
| Distribuciones con asimetría extrema (60 a 80) | Uso de la **mediana** y no del promedio |

El proceso completo tiene 16 pasos, cada uno con su justificación: [documentación de la limpieza](documentacion/limpieza_de_datos.md) · [notebook de limpieza](notebooks/01_limpieza_empresas_grandes_colombia.ipynb).

## 4. Las preguntas y lo que respondieron los datos

Se plantearon 9 preguntas de análisis, cada una con el gráfico recomendado y la justificación de por qué ese gráfico ([notebook de análisis](notebooks/02_analisis_preguntas_empresas_colombia.ipynb)). Estos son los cuatro hallazgos principales:

### Cien empresas generan un tercio de los ingresos

El top 100 concentró el **33,2 %** de los ingresos en 2025 y la mitad más pequeña del ranking, apenas el **9,0 %**. El índice de Gini de los ingresos pasó de 0,76 en 2022 a **0,72** en 2025: la concentración bajó un poco, pero sigue siendo muy alta.

### Vender no es ganar

| Macrosector | % de ingresos | % de ganancias netas | Brecha (puntos) |
|---|---:|---:|---:|
| Servicios | 26,4 % | 54,2 % | +27,8 |
| Construcción | 4,9 % | 6,2 % | +1,3 |
| Minero | 9,0 % | 10,0 % | +1,0 |
| Agropecuario | 2,3 % | 1,2 % | −1,1 |
| Manufactura | 22,9 % | 15,8 % | −7,1 |
| Comercio | 34,6 % | 12,5 % | −22,1 |

![Comercio vende más; Servicios gana más](img/04_modulo3_vender_no_es_ganar.png)

### El riesgo cambia de forma según el sector

Minería tiene el mayor margen neto mediano (**17,6 %**) y el menor endeudamiento, pero también la mayor proporción de empresas con pérdidas en 2025 (**18,6 %**). Construcción es el sector más endeudado (**66,7 %** mediano) y Comercio el de margen más bajo (**2,1 %**).

### Doble concentración: pocas empresas y pocas regiones

Bogotá - Cundinamarca reúne el **48,1 %** de las grandes empresas y el **56,4 %** de sus ingresos. Los ingresos totales crecieron de 1.306 billones en 2021 a un máximo de 1.909 billones en 2023.

## 5. Las decisiones

| Para quién | Decisión que permite tomar el dataset |
|---|---|
| **Bancos y entidades financieras** | Ajustar cupos de crédito por sector: en Comercio, facturar mucho no garantiza capacidad de pago |
| **Inversionistas nacionales y extranjeros** | Priorizar sectores que convierten ventas en ganancias (Servicios) y cubrir el riesgo en sectores volátiles (Minería) |
| **Gobierno y entidades de fomento** | Diseñar incentivos regionales para reducir la concentración en tres centros urbanos |
| **Empresas y proveedores** | Elegir clientes estables: solo 5.917 de 15.032 empresas estuvieron en el ranking los cinco años |

> **Mensaje principal:** la escala de ventas no equivale a rentabilidad ni a estabilidad. Para decidir sobre crédito, inversión o política pública hay que mirar la eficiencia, el endeudamiento y la concentración regional.

El análisis completo, con recomendaciones, matriz de decisiones, limitaciones y fuentes, está en el **[informe ejecutivo](informe/informe_ejecutivo_empresas_colombia.pdf)**.

## 6. La aplicación web

Una aplicación hecha con HTML, CSS y JavaScript, sin librerías externas, que corre completa en el navegador. Tiene tres módulos que siguen la historia del proyecto:

| Módulo | Qué hace |
|---|---|
| **1 · Limpieza de datos** | Carga la base original y ejecuta los 16 pasos de limpieza, con la justificación de cada uno y la exportación de la base limpia |
| **2 · Preguntas de análisis** | Responde las 9 preguntas con el gráfico recomendado, su justificación y una conclusión |
| **3 · Contexto y decisiones** | Se activa al ejecutar las 9 preguntas: contexto económico, hallazgos, recomendaciones y matriz de decisiones |

**[Abrir la aplicación](https://starleen1996.github.io/analisis-empresas-grandes-colombia/)** · código en [`docs/`](docs/)

![Módulo 2: pregunta con gráfico y conclusión](img/02_modulo2_pregunta.png)

![Módulo 3: contexto y decisiones del negocio](img/03_modulo3_mensaje.png)

## 7. Estructura del repositorio

```
├── datos/
│   ├── original/        Base original (50.000 × 14)
│   └── limpio/          Base limpia (50.000 × 41), diccionario y registro de limpieza
├── notebooks/           Limpieza y análisis en Google Colab
├── docs/                Aplicación web (publicada con GitHub Pages)
├── informe/             Informe ejecutivo en PDF
├── documentacion/       Documentación detallada de la limpieza
├── powerbi/             Tablas en modelo estrella para Power BI
└── img/                 Capturas de la aplicación
```

## 8. Cómo reproducirlo

1. Abre [`notebooks/01_limpieza_empresas_grandes_colombia.ipynb`](notebooks/01_limpieza_empresas_grandes_colombia.ipynb) en Google Colab, ejecuta todas las celdas y sube la base original cuando lo pida.
2. Abre [`notebooks/02_analisis_preguntas_empresas_colombia.ipynb`](notebooks/02_analisis_preguntas_empresas_colombia.ipynb) y carga la base limpia para generar los gráficos.
3. Para el tablero, importa [`powerbi/empresas_grandes_colombia_powerbi.xlsx`](powerbi/empresas_grandes_colombia_powerbi.xlsx) en Power BI.

## 9. Herramientas y uso responsable de IA

**Herramientas:** Python (pandas, matplotlib), Google Colab, HTML/CSS/JavaScript, Power BI y GitHub Pages.

**Uso de IA:** Claude apoyó la escritura del código de limpieza, la aplicación web y la estructura del informe; NotebookLM se usó para buscar y sintetizar las fuentes del contexto económico. Las cifras se recalcularon y verificaron en Google Colab contra la base limpia, y las citas se revisaron contra las fuentes originales. El dataset es público y no contiene datos personales.

## 10. Limitaciones

- Solo incluye las 10.000 empresas más grandes: no refleja a las mipymes ni a la economía informal.
- Las cifras están en pesos corrientes e incluyen la inflación del periodo.
- La fuente reporta billones con dos decimales, así que las cifras pequeñas pierden precisión por redondeo.
- Los datos son autorreportados por las empresas ante sus supervisores.

---

## Autora

**Starleen Gaviria Medina**
Proyecto final del Bootcamp Estud-IA de ESUMER: *Análisis y Visualización de Datos para la Toma de Decisiones*.

[GitHub](https://github.com/Starleen1996)
