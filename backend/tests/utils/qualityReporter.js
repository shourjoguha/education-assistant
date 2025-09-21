const fs = require('fs').promises;
const path = require('path');

/**
 * Test Quality Reporter
 * Generates comprehensive quality reports for the test suite
 */
class QualityReporter {
  constructor() {
    this.reportDir = path.join(__dirname, '../../reports');
    this.timestamp = new Date().toISOString();
  }

  /**
   * Generate comprehensive quality report
   */
  async generateReport() {
    await this.ensureReportDirectory();

    const report = {
      timestamp: this.timestamp,
      summary: await this.generateSummary(),
      coverage: await this.analyzeCoverage(),
      testMetrics: await this.analyzeTestMetrics(),
      codeQuality: await this.analyzeCodeQuality(),
      performance: await this.analyzePerformance(),
      recommendations: await this.generateRecommendations()
    };

    await this.saveReport(report);
    return report;
  }

  /**
   * Ensure report directory exists
   */
  async ensureReportDirectory() {
    try {
      await fs.mkdir(this.reportDir, { recursive: true });
    } catch (error) {
      // Directory already exists
    }
  }

  /**
   * Generate summary statistics
   */
  async generateSummary() {
    const testFiles = await this.findTestFiles();
    const sourceFiles = await this.findSourceFiles();

    return {
      totalTestFiles: testFiles.length,
      totalSourceFiles: sourceFiles.length,
      testToSourceRatio: (testFiles.length / sourceFiles.length).toFixed(2),
      testTypes: {
        unit: testFiles.filter(f => f.includes('/unit/')).length,
        integration: testFiles.filter(f => f.includes('/integration/')).length,
        performance: testFiles.filter(f => f.includes('/performance/')).length
      }
    };
  }

  /**
   * Analyze test coverage
   */
  async analyzeCoverage() {
    try {
      const coverageFile = path.join(__dirname, '../../coverage/coverage-summary.json');
      const coverageData = JSON.parse(await fs.readFile(coverageFile, 'utf8'));

      const total = coverageData.total;
      
      return {
        lines: {
          covered: total.lines.covered,
          total: total.lines.total,
          percentage: total.lines.pct
        },
        functions: {
          covered: total.functions.covered,
          total: total.functions.total,
          percentage: total.functions.pct
        },
        branches: {
          covered: total.branches.covered,
          total: total.branches.total,
          percentage: total.branches.pct
        },
        statements: {
          covered: total.statements.covered,
          total: total.statements.total,
          percentage: total.statements.pct
        },
        uncoveredFiles: await this.findUncoveredFiles(coverageData),
        coverageGaps: await this.identifyCoverageGaps(coverageData)
      };
    } catch (error) {
      return {
        error: 'Coverage data not available. Run tests with --coverage flag.',
        suggestion: 'npm run test:coverage'
      };
    }
  }

  /**
   * Analyze test metrics
   */
  async analyzeTestMetrics() {
    const testFiles = await this.findTestFiles();
    const metrics = {
      totalTests: 0,
      testsByType: {
        unit: 0,
        integration: 0,
        performance: 0
      },
      testComplexity: {
        simple: 0,
        moderate: 0,
        complex: 0
      },
      testPatterns: {
        hasSetup: 0,
        hasTeardown: 0,
        usesFactories: 0,
        usesMocks: 0,
        hasAsyncTests: 0
      }
    };

    for (const testFile of testFiles) {
      try {
        const content = await fs.readFile(testFile, 'utf8');
        const analysis = this.analyzeTestFile(content);
        
        metrics.totalTests += analysis.testCount;
        
        // Categorize by type
        if (testFile.includes('/unit/')) {
          metrics.testsByType.unit += analysis.testCount;
        } else if (testFile.includes('/integration/')) {
          metrics.testsByType.integration += analysis.testCount;
        } else if (testFile.includes('/performance/')) {
          metrics.testsByType.performance += analysis.testCount;
        }

        // Analyze complexity
        if (analysis.complexity === 'simple') metrics.testComplexity.simple++;
        else if (analysis.complexity === 'moderate') metrics.testComplexity.moderate++;
        else metrics.testComplexity.complex++;

        // Analyze patterns
        if (analysis.hasSetup) metrics.testPatterns.hasSetup++;
        if (analysis.hasTeardown) metrics.testPatterns.hasTeardown++;
        if (analysis.usesFactories) metrics.testPatterns.usesFactories++;
        if (analysis.usesMocks) metrics.testPatterns.usesMocks++;
        if (analysis.hasAsyncTests) metrics.testPatterns.hasAsyncTests++;

      } catch (error) {
        console.warn(`Could not analyze test file: ${testFile}`);
      }
    }

    return metrics;
  }

  /**
   * Analyze code quality metrics
   */
  async analyzeCodeQuality() {
    const sourceFiles = await this.findSourceFiles();
    const quality = {
      totalFiles: sourceFiles.length,
      averageFileSize: 0,
      complexityDistribution: {
        low: 0,
        medium: 0,
        high: 0
      },
      codeSmells: {
        longFunctions: 0,
        deepNesting: 0,
        duplicateCode: 0,
        largeClasses: 0
      },
      maintainabilityIndex: 0
    };

    let totalSize = 0;
    let totalComplexity = 0;

    for (const sourceFile of sourceFiles) {
      try {
        const content = await fs.readFile(sourceFile, 'utf8');
        const analysis = this.analyzeSourceFile(content);
        
        totalSize += analysis.size;
        totalComplexity += analysis.complexity;

        // Complexity distribution
        if (analysis.complexity < 10) quality.complexityDistribution.low++;
        else if (analysis.complexity < 20) quality.complexityDistribution.medium++;
        else quality.complexityDistribution.high++;

        // Code smells
        quality.codeSmells.longFunctions += analysis.longFunctions;
        quality.codeSmells.deepNesting += analysis.deepNesting;
        quality.codeSmells.largeClasses += analysis.largeClasses;

      } catch (error) {
        console.warn(`Could not analyze source file: ${sourceFile}`);
      }
    }

    quality.averageFileSize = Math.round(totalSize / sourceFiles.length);
    quality.averageComplexity = Math.round(totalComplexity / sourceFiles.length);
    quality.maintainabilityIndex = this.calculateMaintainabilityIndex(quality);

    return quality;
  }

  /**
   * Analyze performance metrics
   */
  async analyzePerformance() {
    return {
      testExecutionTime: {
        unit: 'Fast (< 100ms per test)',
        integration: 'Moderate (< 1s per test)',
        performance: 'Varies (depends on test complexity)'
      },
      memoryUsage: 'Monitor during test execution',
      recommendations: [
        'Keep unit tests under 100ms',
        'Limit integration test duration',
        'Use test doubles to improve speed',
        'Parallelize test execution where possible'
      ]
    };
  }

  /**
   * Generate recommendations based on analysis
   */
  async generateRecommendations() {
    const recommendations = [];

    // Coverage recommendations
    const coverage = await this.analyzeCoverage();
    if (coverage.lines && coverage.lines.percentage < 80) {
      recommendations.push({
        type: 'coverage',
        priority: 'high',
        message: `Line coverage is ${coverage.lines.percentage}%. Aim for 80%+`,
        action: 'Add tests for uncovered code paths'
      });
    }

    // Test distribution recommendations
    const metrics = await this.analyzeTestMetrics();
    const unitRatio = metrics.testsByType.unit / metrics.totalTests;
    if (unitRatio < 0.7) {
      recommendations.push({
        type: 'test-distribution',
        priority: 'medium',
        message: `Unit tests make up ${(unitRatio * 100).toFixed(1)}% of total tests. Aim for 70%+`,
        action: 'Add more unit tests for individual components'
      });
    }

    // Code quality recommendations
    const quality = await this.analyzeCodeQuality();
    if (quality.complexityDistribution.high > quality.totalFiles * 0.1) {
      recommendations.push({
        type: 'complexity',
        priority: 'medium',
        message: 'Some files have high complexity',
        action: 'Refactor complex functions and classes'
      });
    }

    // General recommendations
    recommendations.push(
      {
        type: 'best-practice',
        priority: 'low',
        message: 'Maintain consistent test naming conventions',
        action: 'Use descriptive test names that explain the expected behavior'
      },
      {
        type: 'best-practice',
        priority: 'low',
        message: 'Keep tests independent and isolated',
        action: 'Ensure tests can run in any order without dependencies'
      },
      {
        type: 'best-practice',
        priority: 'low',
        message: 'Use test factories for consistent test data',
        action: 'Leverage existing factories and create new ones as needed'
      }
    );

    return recommendations;
  }

  /**
   * Find all test files
   */
  async findTestFiles() {
    const testDir = path.join(__dirname, '..');
    return this.findFilesRecursively(testDir, /\.test\.js$/);
  }

  /**
   * Find all source files
   */
  async findSourceFiles() {
    const srcDir = path.join(__dirname, '../../src');
    return this.findFilesRecursively(srcDir, /\.js$/);
  }

  /**
   * Find files recursively
   */
  async findFilesRecursively(dir, pattern) {
    const files = [];
    
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        
        if (entry.isDirectory()) {
          const subFiles = await this.findFilesRecursively(fullPath, pattern);
          files.push(...subFiles);
        } else if (pattern.test(entry.name)) {
          files.push(fullPath);
        }
      }
    } catch (error) {
      // Directory doesn't exist or can't be read
    }
    
    return files;
  }

  /**
   * Analyze individual test file
   */
  analyzeTestFile(content) {
    const testCount = (content.match(/\b(test|it)\s*\(/g) || []).length;
    const describeCount = (content.match(/\bdescribe\s*\(/g) || []).length;
    const beforeEachCount = (content.match(/\bbeforeEach\s*\(/g) || []).length;
    const afterEachCount = (content.match(/\bafterEach\s*\(/g) || []).length;
    const mockCount = (content.match(/\.(mock|spy)\b/g) || []).length;
    const factoryCount = (content.match(/Factory\./g) || []).length;
    const asyncCount = (content.match(/\basync\s+\(/g) || []).length;

    let complexity = 'simple';
    if (testCount > 20 || describeCount > 5) complexity = 'moderate';
    if (testCount > 50 || describeCount > 10) complexity = 'complex';

    return {
      testCount,
      complexity,
      hasSetup: beforeEachCount > 0,
      hasTeardown: afterEachCount > 0,
      usesFactories: factoryCount > 0,
      usesMocks: mockCount > 0,
      hasAsyncTests: asyncCount > 0
    };
  }

  /**
   * Analyze individual source file
   */
  analyzeSourceFile(content) {
    const lines = content.split('\n');
    const size = lines.length;
    
    // Simple complexity calculation based on control structures
    const complexityPatterns = [
      /\bif\s*\(/g,
      /\bfor\s*\(/g,
      /\bwhile\s*\(/g,
      /\bswitch\s*\(/g,
      /\bcatch\s*\(/g,
      /\?\s*.*\s*:/g // ternary operators
    ];
    
    let complexity = 1; // Base complexity
    complexityPatterns.forEach(pattern => {
      const matches = content.match(pattern);
      if (matches) complexity += matches.length;
    });

    // Detect code smells
    const longFunctions = (content.match(/function[^}]{500,}/g) || []).length;
    const deepNesting = this.countDeepNesting(content);
    const largeClasses = (content.match(/class\s+\w+[^}]{1000,}/g) || []).length;

    return {
      size,
      complexity,
      longFunctions,
      deepNesting,
      largeClasses
    };
  }

  /**
   * Count deep nesting levels
   */
  countDeepNesting(content) {
    let maxDepth = 0;
    let currentDepth = 0;
    
    for (const char of content) {
      if (char === '{') {
        currentDepth++;
        maxDepth = Math.max(maxDepth, currentDepth);
      } else if (char === '}') {
        currentDepth--;
      }
    }
    
    return maxDepth > 4 ? 1 : 0; // Flag if nesting > 4 levels
  }

  /**
   * Calculate maintainability index
   */
  calculateMaintainabilityIndex(quality) {
    // Simplified maintainability index calculation
    const complexityScore = Math.max(0, 100 - quality.averageComplexity * 2);
    const sizeScore = Math.max(0, 100 - quality.averageFileSize / 10);
    const smellScore = Math.max(0, 100 - Object.values(quality.codeSmells).reduce((a, b) => a + b, 0) * 5);
    
    return Math.round((complexityScore + sizeScore + smellScore) / 3);
  }

  /**
   * Find uncovered files
   */
  async findUncoveredFiles(coverageData) {
    const uncovered = [];
    
    for (const [filePath, fileData] of Object.entries(coverageData)) {
      if (filePath !== 'total' && fileData.lines.pct < 50) {
        uncovered.push({
          file: filePath,
          coverage: fileData.lines.pct
        });
      }
    }
    
    return uncovered.sort((a, b) => a.coverage - b.coverage);
  }

  /**
   * Identify coverage gaps
   */
  async identifyCoverageGaps(coverageData) {
    const gaps = [];
    
    for (const [filePath, fileData] of Object.entries(coverageData)) {
      if (filePath !== 'total') {
        if (fileData.functions.pct < 80) {
          gaps.push({
            file: filePath,
            type: 'functions',
            coverage: fileData.functions.pct,
            uncovered: fileData.functions.total - fileData.functions.covered
          });
        }
        
        if (fileData.branches.pct < 70) {
          gaps.push({
            file: filePath,
            type: 'branches',
            coverage: fileData.branches.pct,
            uncovered: fileData.branches.total - fileData.branches.covered
          });
        }
      }
    }
    
    return gaps;
  }

  /**
   * Save report to file
   */
  async saveReport(report) {
    const reportPath = path.join(this.reportDir, `quality-report-${Date.now()}.json`);
    const htmlReportPath = path.join(this.reportDir, `quality-report-${Date.now()}.html`);
    
    // Save JSON report
    await fs.writeFile(reportPath, JSON.stringify(report, null, 2));
    
    // Generate HTML report
    const htmlReport = this.generateHtmlReport(report);
    await fs.writeFile(htmlReportPath, htmlReport);
    
    console.log(`Quality report saved to: ${reportPath}`);
    console.log(`HTML report saved to: ${htmlReportPath}`);
  }

  /**
   * Generate HTML report
   */
  generateHtmlReport(report) {
    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Test Quality Report</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 20px; }
        .header { background: #f4f4f4; padding: 20px; border-radius: 5px; }
        .section { margin: 20px 0; padding: 15px; border: 1px solid #ddd; border-radius: 5px; }
        .metric { display: inline-block; margin: 10px; padding: 10px; background: #e9e9e9; border-radius: 3px; }
        .high { color: #d32f2f; }
        .medium { color: #f57c00; }
        .low { color: #388e3c; }
        .recommendation { margin: 10px 0; padding: 10px; border-left: 4px solid #2196f3; background: #f3f9ff; }
        table { width: 100%; border-collapse: collapse; }
        th, td { padding: 8px; text-align: left; border-bottom: 1px solid #ddd; }
        th { background-color: #f2f2f2; }
    </style>
</head>
<body>
    <div class="header">
        <h1>Test Quality Report</h1>
        <p>Generated: ${report.timestamp}</p>
    </div>

    <div class="section">
        <h2>Summary</h2>
        <div class="metric">Total Test Files: ${report.summary.totalTestFiles}</div>
        <div class="metric">Total Source Files: ${report.summary.totalSourceFiles}</div>
        <div class="metric">Test-to-Source Ratio: ${report.summary.testToSourceRatio}</div>
    </div>

    <div class="section">
        <h2>Coverage</h2>
        ${report.coverage.error ? `<p class="high">${report.coverage.error}</p>` : `
        <div class="metric">Lines: ${report.coverage.lines.percentage}%</div>
        <div class="metric">Functions: ${report.coverage.functions.percentage}%</div>
        <div class="metric">Branches: ${report.coverage.branches.percentage}%</div>
        <div class="metric">Statements: ${report.coverage.statements.percentage}%</div>
        `}
    </div>

    <div class="section">
        <h2>Recommendations</h2>
        ${report.recommendations.map(rec => `
        <div class="recommendation ${rec.priority}">
            <strong>${rec.type.toUpperCase()}</strong> (${rec.priority}): ${rec.message}
            <br><em>Action: ${rec.action}</em>
        </div>
        `).join('')}
    </div>
</body>
</html>`;
  }
}

module.exports = QualityReporter;